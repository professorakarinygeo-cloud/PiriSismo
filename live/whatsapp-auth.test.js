'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createWhatsAppAuth}=require('./whatsapp-auth');
function setup(){
 let sent,verified,clock=1000,minted=0;const users=new Map();
 const firebaseAuth={async getUser(uid){if(!users.has(uid))throw Object.assign(Error(),{code:'auth/user-not-found'});return users.get(uid)},async createUser({uid}){const u={uid};users.set(uid,u);return u},async setCustomUserClaims(uid,c){users.get(uid).customClaims=c},async createCustomToken(){minted++;return 'firebase-token'}};
 const env={PIRI_WHATSAPP_ENABLED:'true',PIRI_WHATSAPP_SECRET:'s'.repeat(40),OTP_GATEWAY_API_KEY:'test-key',OTP_GATEWAY_URL:'https://gateway.example'};
 const fetchImpl=async(url,options)=>{
 assert.equal(options.headers['x-api-key'],'test-key');const b=JSON.parse(options.body);
 if(url.endsWith('/send')){sent=b;return {ok:true,status:200,json:async()=>({ok:true,code:'OTP_SENT',phone:b.phone.slice(1),purpose:b.purpose,requestId:'req_123',expiresInSeconds:300})}}
 verified=b;assert.equal(b.requestId,'req_123');assert.equal(b.purpose,sent.purpose);
 const match=b.otp==='123456';return {ok:match,status:match?200:400,json:async()=>({ok:match,verified:match,code:match?'OTP_VERIFIED':'OTP_INVALID',phone:b.phone.slice(1),purpose:b.purpose})};
 };
 const a=createWhatsAppAuth({env,firebaseAuth,signingReady:true,fetchImpl,now:()=>clock});
 return {a,send:()=>a.start({number:'+5531999999999',consent:true},'test-ip'),advance:ms=>{clock+=ms},get sent(){return sent},get verified(){return verified},get minted(){return minted}};
}
test('disabled service fails closed',async()=>{const a=createWhatsAppAuth({env:{}});assert.equal(a.enabled,false);assert.equal((await a.start()).status,503)});
test('delegates send and verification, token emitted only after provider success',async()=>{const s=setup(),r=await s.send();assert.equal(r.status,200);assert.equal(s.sent.otpLength,6);assert.equal(s.sent.otp,undefined);assert.equal(s.minted,0);assert.equal((await s.a.verify({challenge:r.data.challenge,code:'111111'},'test-ip')).status,400);assert.equal(s.minted,0);assert.equal((await s.a.verify({challenge:r.data.challenge,code:'123456'},'test-ip')).data.token,'firebase-token');assert.equal(s.minted,1);assert.equal((await s.a.verify({challenge:r.data.challenge,code:'123456'},'test-ip')).status,400)});
test('expired code, cooldown and max attempts',async()=>{const s=setup(),r=await s.send();assert.equal((await s.send()).status,429);s.advance(301000);assert.equal((await s.a.verify({challenge:r.data.challenge,code:'123456'},'test-ip')).status,400);const next=await s.send();for(let i=0;i<5;i++)assert.equal((await s.a.verify({challenge:next.data.challenge,code:'000000'},'test-ip')).status,400);assert.equal((await s.a.verify({challenge:next.data.challenge,code:'123456'},'test-ip')).status,400);assert.equal(s.minted,0)});
test('provider unavailable, rejected or wrong binding never authenticates',async()=>{const s=setup();assert.equal((await s.a.start({number:'+5531999999999',consent:false},'test-ip')).status,400);const a=createWhatsAppAuth({env:{PIRI_WHATSAPP_ENABLED:'true',PIRI_WHATSAPP_SECRET:'s'.repeat(40),OTP_GATEWAY_API_KEY:'key',OTP_GATEWAY_URL:'https://example.com'},signingReady:true,fetchImpl:async()=>({ok:true,status:200,json:async()=>({ok:true,code:'OTP_SENT',phone:'000',purpose:'bad',requestId:'x'})})});assert.equal((await a.start({number:'+5531999999999',consent:true})).status,503)});
