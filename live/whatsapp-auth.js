'use strict';
const crypto=require('node:crypto');

// PiriSismo uses the external MIT-licensed HI-techstore/AuthWapp API.
// The provider, not PiriSismo, generates, sends and verifies the OTP.
function createWhatsAppAuth({env=process.env,firebaseAuth,signingReady=false,fetchImpl=fetch,now=Date.now}={}){
  const secret=env.PIRI_WHATSAPP_SECRET||'', apiKey=env.AUTHWAPP_API_KEY||'';
  let base;
  try{
    const u=new URL(env.AUTHWAPP_URL||'');
    if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash)base=u.href.replace(/\/+$/,'');
  }catch{}
  const enabled=env.PIRI_WHATSAPP_ENABLED==='true'&&signingReady&&!!base&&apiKey.length>=32&&secret.length>=32;
  const pending=new Map(),limits=new Map(),day=86400000;
  const hash=(s)=>crypto.createHmac('sha256',secret).update(s).digest('hex');
  function clean(){
    const t=now();
    for(const [k,v]of pending)if(v.expires<=t)pending.delete(k);
    for(const [k,v]of limits)if(v.until<=t)limits.delete(k);
  }
  function takeMany(rules){
    const t=now();
    if(limits.size>10000)return false;
    const entries=rules.map(([key,cap,period])=>{
      let entry=limits.get(key);
      if(!entry||entry.until<=t)entry={n:0,until:t+period};
      return {key,cap,entry};
    });
    if(entries.some(x=>x.entry.n>=x.cap))return false;
    for(const {key,entry}of entries)limits.set(key,{n:entry.n+1,until:entry.until});
    return true;
  }
  const fail=(status,error)=>({status,data:{error}});
  async function provider(path,data){
    const res=await fetchImpl(base+'/api/v1/'+path,{
      method:data===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(data===undefined?10000:25000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey},
      ...(data===undefined?{}:{body:JSON.stringify(data)})
    });
    let json;
    try{json=await res.json();}catch{json={};}
    return {status:res.status,ok:res.ok,json};
  }
  async function checkSession(requireConnected){
    const r=await provider('session');
    return r.ok&&r.json.ok===true&&r.json.dry_run===false&&
      (!requireConnected||r.json.connected===true);
  }
  async function start({number,consent}={},ip='unknown'){
    if(!enabled)return fail(503,'Login por WhatsApp ainda não configurado.');
    clean();
    if(typeof number!=='string'||consent!==true||!/^\+[1-9]\d{9,14}$/.test(number))
      return fail(400,'Informe seu número internacional e autorize o envio do código.');
    const uid='wa:'+hash('phone:'+number);
    if(pending.size>=500||!takeMany([['send:global',100,day],['send:ip:'+ip,10,3600000],['send:phone:day:'+uid,5,day],['send:phone:minute:'+uid,1,60000]]))
      return fail(429,'Limite de envios atingido. Aguarde antes de tentar novamente.');
    // Private high-entropy purpose binds each verification
    // to this instance's own challenge, not another app's OTP.
    const challenge=crypto.randomBytes(24).toString('hex'), purpose='piri-login-'+crypto.randomBytes(10).toString('hex');
    for(const [key,item]of pending)if(item.uid===uid)pending.delete(key);
    try{
      if(!await checkSession(true))return fail(503,'AuthWapp desconectado ou em modo de teste.');
      const r=await provider('otp/send',{phone:number,purpose});
      if(r.status===429)return fail(429,'Aguarde antes de solicitar outro código.');
      if(!r.ok||r.json.ok!==true||r.json.phone!==number||r.json.purpose!==purpose||typeof r.json.message_id!=='string'||!r.json.message_id){
        return fail(503,'O serviço de WhatsApp não confirmou o envio. Tente mais tarde.');
      }
      const ttl=Math.min(300,Math.max(1,Number(r.json.expires_in)||300));
      pending.set(challenge,{uid,number,purpose,expires:now()+ttl*1000,attempts:0,inFlight:false});
      return {status:200,data:{challenge,expiresIn:ttl}};
    }catch{return fail(503,'Serviço de WhatsApp indisponível. Tente mais tarde.');}
  }
  async function verify({challenge,code}={},ip='unknown'){
    if(!enabled)return fail(503,'Login por WhatsApp ainda não configurado.');
    clean();
    if(typeof challenge!=='string'||! /^[a-f0-9]{48}$/.test(challenge)||typeof code!=='string'||!/^\d{6}$/.test(code))
      return fail(400,'Informe o código de seis dígitos.');
    if(!takeMany([['verify:ip:'+ip,50,3600000]]))return fail(429,'Muitas tentativas. Aguarde.');
    const item=pending.get(challenge);
    if(!item||item.attempts>=5)return fail(400,'Código inválido ou expirado. Solicite outro.');
    if(item.inFlight)return fail(429,'Uma verificação já está em andamento.');
    item.inFlight=true; item.attempts++;
    try{
      if(!await checkSession(false))return fail(503,'AuthWapp desconectado ou em modo de teste.');
      const r=await provider('otp/verify',{phone:item.number,code,purpose:item.purpose});
      if(!r.ok||r.json.ok!==true||r.json.verified!==true||r.json.phone!==item.number||r.json.purpose!==item.purpose){
        if(item.attempts>=5||r.json.error==='code_expired'||r.json.error==='too_many_attempts')pending.delete(challenge);
        return fail(r.status>=500?503:400,r.status>=500?'Serviço de WhatsApp indisponível.':'Código inválido ou expirado.');
      }
      // Single use even if the Firebase sign-in fails.
      if(pending.get(challenge)!==item||item.expires<=now())return fail(400,'Código expirado.');
      pending.delete(challenge);
      let user;
      try{user=await firebaseAuth.getUser(item.uid);}
      catch(e){
        if(e.code!=='auth/user-not-found')throw e;
        try{user=await firebaseAuth.createUser({uid:item.uid});}
        catch(e2){if(e2.code!=='auth/uid-already-exists')throw e2;user=await firebaseAuth.getUser(item.uid);}
      }
      if(user.disabled)return fail(403,'Conta indisponível.');
      if(user.customClaims?.piri_whatsapp_verified!==true)
        await firebaseAuth.setCustomUserClaims(item.uid,{...user.customClaims,piri_whatsapp_verified:true});
      const token=await firebaseAuth.createCustomToken(item.uid,{piri_whatsapp_verified:true});
      return {status:200,data:{token}};
    }catch{return fail(503,'Não foi possível concluir. Solicite outro código se necessário.');}
    finally{item.inFlight=false;if(item.attempts>=5)pending.delete(challenge);}
  }
  return {enabled,start,verify};
}
module.exports={createWhatsAppAuth};
