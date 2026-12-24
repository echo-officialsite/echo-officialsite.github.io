"use strict";
(()=>{const hash=new URLSearchParams(location.hash.slice(1)); let token=hash.get("token_hash"); let invalid=location.hash.length>1&&!token;
if(token||invalid){history.replaceState(null,"",location.pathname);}
window.takeEchoRecoveryLink=()=>{const value={token,invalid};token=null;invalid=false;delete window.takeEchoRecoveryLink;return value;};
})();