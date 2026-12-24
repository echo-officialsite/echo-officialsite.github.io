"use strict";
const assert=require("node:assert/strict");
const {test}=require("node:test");
require("./mock.js");
const {randomHex,createMock,digest}=globalThis.EchoBetaMock;
const body=()=>({id:randomHex(16),secret:randomHex(32)});
const opts={source:"synthetic-A",captcha:true};
function client(config={}){return createMock({rateLimit:100,...config});}
async function submitAndApprove(m,b){assert.equal((await m.request("submit",b,opts)).ok,true);assert.equal((await m.adminDecide(b.id,"approved")).ok,true);}
test("CSPRNG sizes, unique credentials and domain separation",async()=>{
 const ids=new Set(),secrets=new Set();for(let i=0;i<100;i++){const b=body();assert.match(b.id,/^[a-f0-9]{32}$/);assert.match(b.secret,/^[a-f0-9]{64}$/);ids.add(b.id);secrets.add(b.secret);}assert.equal(ids.size,100);assert.equal(secrets.size,100);
 const b=body(),a=await digest("application",b.id,b.secret),v=await digest("invitation",b.id,b.secret);
 assert.match(a,/^[a-f0-9]{64}$/);assert.notEqual(a,v);assert.notEqual(a,b.secret);
});
test("submit, admin metadata minimization, pending, manual approval/rejection",async()=>{
 const m=client(),a=body(),b=body();
 assert.deepEqual(await m.request("submit",a,opts),{ok:true,status:"pending"});
 assert.deepEqual(await m.adminList(),[{id:a.id,status:"pending"}]);
 assert.deepEqual(await m.request("status",a,opts),{ok:true,status:"pending",invitation:"none"});
 assert.equal((await m.request("issue",{...a,invitation:randomHex(32)},opts)).ok,false);
 assert.equal((await m.adminDecide(a.id,"approved")).ok,true);
 assert.equal((await m.request("status",a,opts)).status,"approved");
 assert.equal((await m.request("submit",b,opts)).ok,true);
 assert.equal((await m.adminDecide(b.id,"rejected")).ok,true);
 assert.equal((await m.request("status",b,opts)).status,"rejected");
 assert.equal((await m.request("issue",{...b,invitation:randomHex(32)},opts)).ok,false);
 assert.equal((await m.adminDecide(b.id,"approved")).ok,false);
 assert.equal((await m.request("adminDecide",{...b},opts)).ok,false);
});
test("unknown ID, wrong secret and expired credential return identical failure",async()=>{
 let time=0;const m=client({now:()=>time,lifetimeMs:1000}),b=body();await m.request("submit",b,opts);
 const wrong=await m.request("status",{id:b.id,secret:randomHex(32)},opts);
 const missing=await m.request("status",{id:randomHex(16),secret:b.secret},opts);
 time+=1001;const expired=await m.request("status",b,opts);
 assert.deepEqual(wrong,{ok:false,code:"unavailable"});assert.deepEqual(missing,wrong);assert.deepEqual(expired,wrong);
 assert.deepEqual(await m.adminList(),[]);
});
test("reject personal-data fields, extra keys, malformed values, missing test proof and replayed submit",async()=>{
 const m=client(),b=body();assert.equal((await m.request("submit",{...b,email:"synthetic@example.invalid"},opts)).ok,false);
 assert.equal((await m.request("submit",{...b,discord:"synthetic"},opts)).ok,false);
 assert.equal((await m.request("submit",{...b,secret:"short"},opts)).ok,false);
 assert.equal((await m.request("submit",b,{source:"synthetic",captcha:false})).ok,false);
 assert.equal((await m.request("submit",b,opts)).ok,true);assert.equal((await m.request("submit",b,opts)).ok,false);
});
test("global and per-route quotas, concurrent submission and approval",async()=>{
 const m=client({maxApplications:2,maxApproved:1}),bs=[body(),body(),body()];
 const rr=await Promise.all(bs.map(b=>m.request("submit",b,opts)));
 assert.equal(rr.filter(r=>r.ok).length,2);
 const ar=await Promise.all(bs.map(b=>m.adminDecide(b.id,"approved")));
 assert.equal(ar.filter(r=>r.ok).length,1);
});
test("rate limit and fake challenge; global quota cannot be evaded by changing mock source",async()=>{
 let time=0;const m=client({now:()=>time,rateLimit:2,windowMs:1000});
 const a=body(),b=body(),c=body();
 assert.equal((await m.request("submit",a,opts)).ok,true);
 assert.equal((await m.request("submit",b,{source:"synthetic-B",captcha:true})).ok,true);
 assert.deepEqual(await m.request("submit",c,{source:"synthetic-C",captcha:true}),{ok:false,code:"rate_limited"});
 time=1001;assert.equal((await m.request("submit",c,opts)).ok,true);
});
test("invitation issue once, wrong token, concurrent redemption and replay",async()=>{
 const m=client(),b=body();await submitAndApprove(m,b);
 const i={...b,invitation:randomHex(32)};
 assert.deepEqual(await m.request("issue",i,opts),{ok:true,status:"issued"});
 assert.equal((await m.request("issue",{...b,invitation:randomHex(32)},opts)).ok,false);
 assert.equal((await m.request("redeem",{...b,invitation:randomHex(32)},opts)).ok,false);
 const rr=await Promise.all([m.request("redeem",i,opts),m.request("redeem",i,opts)]);
 assert.equal(rr.filter(r=>r.ok).length,1);
 assert.equal((await m.request("redeem",i,opts)).ok,false);
 assert.equal((await m.request("issue",{...b,invitation:randomHex(32)},opts)).ok,false);
 assert.deepEqual(await m.request("status",b,opts),{ok:true,status:"approved",invitation:"used"});
 assert.deepEqual(await m.adminList(),[{id:b.id,status:"approved"}]);
});
test("invite expires and can only be replaced before redemption",async()=>{
 let time=0;const m=client({now:()=>time,invitationMs:50,lifetimeMs:500}),b=body();await submitAndApprove(m,b);
 const i={...b,invitation:randomHex(32)};assert.equal((await m.request("issue",i,opts)).ok,true);
 time=51;assert.equal((await m.request("redeem",i,opts)).ok,false);
 const j={...b,invitation:randomHex(32)};assert.equal((await m.request("issue",j,opts)).ok,true);
 assert.equal((await m.request("redeem",i,opts)).ok,false);assert.equal((await m.request("redeem",j,opts)).ok,true);
});
