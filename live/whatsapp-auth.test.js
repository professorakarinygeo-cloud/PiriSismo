'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createWhatsAppAuth}=require('./whatsapp-auth');
function setup({dryRun=false,connected=true,badPurpose=false}={}){
 let sent,verified,clock=1000,minted=0;const users=new Map();
 const firebaseAuth={async getUser(uid){if(!users.has(uid))throw Object.assign(Error(),{code:'auth/user-not-found'});return users.get(uid)},async createUser({uid}){const u={uid};users.set(uid,u);return u},async setCustomUserClaims(uid,c){users.get(uid).customClaims=c},async createCustomToken(){minted++;return 'firebase-token'}};
 const apiKey='k'.repeat(40),env={PIRI_WHATSAPP_ENABLED:'true',PIRI_WHATSAPP_SECRET:'s'.repeat(40),AUTHWAPP_API_KEY:apiKey,AUTHWAPP_URL:'https://gateway.example'};
 const fetchImpl=async(url,options)=>{
 assert.equal(options.headers.Authorization,'Bearer '+apiKey);
 if(url.endsWith('/session')){assert.equal(options.method,'GET');return {ok:true,status:200,json:async()=>({ok:true,dry_run:dryRun,connected})}}
 const b=JSON.parse(options.body);assert.equal(options.method,'POST');
 if(url.endsWith('/otp/send')){sent=b;return {ok:true,status:200,json:async()=>({ok:true,phone:b.phone,purpose:badPurpose?'wrong':b.purpose,message_id:'msg_123',expires_in:300})}}
 verified=b;assert.equal(b.purpose,sent.purpose);assert.equal(b.phone,sent.phone);
 const match=b.code==='123456';return {ok:match,status:match?200:422,json:async()=>({ok:match,verified:match,phone:b.phone,purpose:b.purpose,error:match?undefined:'invalid_code'})};
 };
 const a=createWhatsAppAuth({env,firebaseAuth,signingReady:true,fetchImpl,now:()=>clock});
 return {a,send:()=>a.start({number:'+5531999999999',consent:true},'test-ip'),advance:ms=>{clock+=ms},get sent(){return sent},get verified(){return verified},get minted(){return minted}};
}
test('disabled service fails closed',async()=>{const a=createWhatsAppAuth({env:{}});assert.equal(a.enabled,false);assert.equal((await a.start()).status,503)});
test('delegates send and verification to AuthWapp; token only on success and single use',async()=>{const s=setup(),r=await s.send();assert.equal(r.status,200);assert.equal(s.sent.phone,'+5531999999999');assert.equal(s.sent.code,undefined);assert.equal(s.minted,0);assert.equal((await s.a.verify({challenge:r.data.challenge,code:'111111'},'test-ip')).status,400);assert.equal(s.minted,0);assert.equal((await s.a.verify({challenge:r.data.challenge,code:'123456'},'test-ip')).data.token,'firebase-token');assert.equal(s.minted,1);assert.equal((await s.a.verify({challenge:r.data.challenge,code:'123456'},'test-ip')).status,400)});
test('expired code, cooldown and max attempts',async()=>{const s=setup(),r=await s.send();assert.equal((await s.send()).status,429);s.advance(301000);assert.equal((await s.a.verify({challenge:r.data.challenge,code:'123456'},'test-ip')).status,400);const next=await s.send();for(let i=0;i<5;i++)assert.equal((await s.a.verify({challenge:next.data.challenge,code:'000000'},'test-ip')).status,400);assert.equal((await s.a.verify({challenge:next.data.challenge,code:'123456'},'test-ip')).status,400);assert.equal(s.minted,0)});
test('provider in test mode or offline never sends or authenticates',async()=>{for(const s of [setup({dryRun:true}),setup({connected:false})]){assert.equal((await s.send()).status,503);assert.equal(s.sent,undefined);assert.equal(s.minted,0)}});
test('consent and response binding required',async()=>{const s=setup({badPurpose:true});assert.equal((await s.a.start({number:'+5531999999999',consent:false},'test-ip')).status,400);assert.equal((await s.send()).status,503);assert.equal(s.minted,0)});
