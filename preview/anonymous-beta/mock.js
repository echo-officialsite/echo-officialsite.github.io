"use strict";
/* Offline-only reference service. No network, persistent storage, cookies, or personal data. */
(function (root) {
  const ID_RE = /^[0-9a-f]{32}$/;
  const SECRET_RE = /^[0-9a-f]{64}$/;
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  function randomHex(n, cryptoProvider = root.crypto) {
    if (!cryptoProvider || !cryptoProvider.getRandomValues) throw Error("Secure randomness unavailable");
    return Array.from(cryptoProvider.getRandomValues(new Uint8Array(n)), x=>x.toString(16).padStart(2,"0")).join("");
  }
  async function digest(domain, id, secret, cryptoProvider = root.crypto) {
    if (!ID_RE.test(id) || !SECRET_RE.test(secret)) return null;
    const bytes = new TextEncoder().encode("echo-beta/v1:" + domain + ":" + id + ":" + secret);
    const hash = await cryptoProvider.subtle.digest("SHA-256", bytes);
    bytes.fill(0);
    return Array.from(new Uint8Array(hash), x=>x.toString(16).padStart(2,"0")).join("");
  }
  function same(a,b) { // fixed-length mock comparison
    if (typeof a!=="string" || typeof b!=="string" || a.length!==b.length) return false;
    let diff=0; for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
    return diff===0;
  }
  function hasKeys(body, expected) {
    return !!body && typeof body==="object" && !Array.isArray(body)
      && Object.keys(body).length===expected.length && expected.every(k=>own(body,k));
  }
  function createMock({now=()=>Date.now(), cryptoProvider=root.crypto, maxApplications=25,
      maxApproved=10, rateLimit=8, windowMs=60000, lifetimeMs=86400000, invitationMs=900000}={}) {
    const rows=new Map(), buckets=new Map();
    // In a real gateway the source label is an ephemeral, separately protected abuse-control key,
    // never a value supplied by the browser. Here it is a fixed synthetic test label.
    let accepted=0, approved=0; let busy=Promise.resolve();
    function atomic(work){const run=busy.then(work);busy=run.catch(()=>{});return run;}
    function prune(){
      const t=now();
      for(const [id,r] of rows) if(r.expiry<=t)rows.delete(id);
      for(const [key,b] of buckets) if(b.until<=t) buckets.delete(key);
    }
    function limited(source, route) {
      const t=now(), key=route+":"+source;
      let b=buckets.get(key);if(!b||b.until<=t){b={count:0,until:t+windowMs};buckets.set(key,b);}
      if(b.count>=rateLimit)return true;b.count++;return false;
    }
    const fail=()=>({ok:false,code:"unavailable"}); const throttled=()=>({ok:false,code:"rate_limited"});
    function valid(b){return ID_RE.test(b.id)&&SECRET_RE.test(b.secret);}
    async function request(route,body,{source="demo",captcha=false}={}){
      return atomic(async()=>{
        prune();
        if(!["submit","status","issue","redeem"].includes(route))return fail();
        if(limited(source,route)||limited("global",route))return throttled();
        if(!captcha)return fail(); // SYNTHETIC bool, never valid proof for a real deployment.
        const keys=route==="issue"||route==="redeem"?["id","secret","invitation"]:["id","secret"];
        if(!hasKeys(body,keys)||!valid(body))return fail();
        if(keys.length===3&&!SECRET_RE.test(body.invitation))return fail();
        const proof=await digest("application",body.id,body.secret,cryptoProvider);
        const row=rows.get(body.id);
        if(route==="submit"){
          if(row||accepted>=maxApplications)return fail();
          rows.set(body.id,{proof,status:"pending",expiry:now()+lifetimeMs,invite:null,inviteExpiry:0,redeemed:false});
          accepted++;return {ok:true,status:"pending"};
        }
        // Unknown id, wrong secret and expired rows have exactly the same response.
        if(!row||!same(row.proof,proof))return fail();
        if(route==="status")return {ok:true,status:row.status,invitation:row.redeemed?"used":row.invite&&row.inviteExpiry>now()?"issued":"none"};
        if(row.status!=="approved"||row.redeemed)return fail();
        const invitationProof=await digest("invitation",body.id,body.invitation,cryptoProvider);
        if(route==="issue"){
          if(row.invite&&row.inviteExpiry>now())return fail();
          row.invite=invitationProof;row.inviteExpiry=Math.min(row.expiry,now()+invitationMs);
          return {ok:true,status:"issued"};
        }
        if(row.inviteExpiry<=now()||!same(row.invite,invitationProof))return fail();
        row.redeemed=true;row.invite=null;row.inviteExpiry=0;
        return {ok:true,status:"redeemed",file:"DEMO ONLY. No installer is attached."};
      });
    }
    // Local simulation only; future admin must be a separate owner-authenticated path.
    function adminList(){return atomic(()=>{prune();return Array.from(rows,([id,r])=>({id,status:r.status}));});}
    function adminDecide(id,decision){return atomic(()=>{prune();const row=rows.get(id);
      if(!row||row.status!=="pending"||!["approved","rejected"].includes(decision))return fail();
      if(decision==="approved"){if(approved>=maxApproved)return fail();approved++;}
      row.status=decision;return {ok:true,status:decision};
    });}
    return Object.freeze({request,adminList,adminDecide});
  }
  root.EchoBetaMock=Object.freeze({randomHex,digest,createMock});
})(globalThis);
