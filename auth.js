// PiriSismo — autenticação Firebase (e-mail e senha ou WhatsApp por código).
// Configuração pública do aplicativo Web; não coloque chaves privadas aqui.
(async () => {
  const panel = document.getElementById("piri-auth");
  if (!panel) return;
  const el = id => document.getElementById("piri-auth-" + id);
  const status = message => { el("status").textContent = message; };
  const form = el("form");
  const account = el("account");
  const email = () => el("email").value.trim();
  const password = () => el("password").value;

  try {
    const version = "11.0.2";
    const sdk = "https://www.gstatic.com/firebasejs/" + version + "/";
    const [{ initializeApp }, {
      getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
      sendEmailVerification, sendPasswordResetEmail, signOut, onAuthStateChanged, reload, signInWithCustomToken
    }] = await Promise.all([import(sdk + "firebase-app.js"), import(sdk + "firebase-auth.js")]);

    const app = initializeApp({
      apiKey: "AIzaSyCdA60-6PELGoathyfEAsCxQZvbbtrWOMI",
      authDomain: "pirisismo.firebaseapp.com",
      projectId: "pirisismo",
      storageBucket: "pirisismo.firebasestorage.app",
      messagingSenderId: "154067910321",
      appId: "1:154067910321:web:885ac996b441e8f50bec90"
    });
    const auth = getAuth(app);
    const api = "https://piri-sismo.onrender.com";
    const waForm = el("wa-form");
    let method = "email", waAvailable = false, challenge = null, whatsappVerifiedUid = null, renderId = 0;
    const isVerified = user => !!(user?.emailVerified || (user && user.uid === whatsappVerifiedUid));
    function updateMethods() {
      const loggedIn = !!auth.currentUser;
      el("methods").hidden = loggedIn;
      form.hidden = loggedIn || method !== "email";
      waForm.hidden = loggedIn || method !== "wa";
      el("method-email").setAttribute("aria-pressed",String(method === "email"));
      el("method-wa").setAttribute("aria-pressed",String(method === "wa"));
      el("wa-send").disabled = !waAvailable || busy;
      el("wa-verify").disabled = !waAvailable || !challenge || busy;
    }
    function clearChallenge(){
      challenge=null;
      el("wa-code").value="";
      el("wa-codebox").hidden=true;
      el("wa-code").required=false;
      updateMethods();
    }
    window.PiriAuth = {
      verified: () => isVerified(auth.currentUser),
      token: async () => {
        if (!isVerified(auth.currentUser)) throw Error("Entre com e-mail ou WhatsApp verificado primeiro.");
        return auth.currentUser.getIdToken();
      }
    };
    async function render(user) {
      const currentRender=++renderId;
      whatsappVerifiedUid=null;
      if(user?.uid.startsWith("wa:")){
        try {
          const result=await user.getIdTokenResult();
          if(currentRender!==renderId||auth.currentUser?.uid!==user.uid)return;
          if(result.claims.piri_whatsapp_verified===true)whatsappVerifiedUid=user.uid;
        } catch {}
      }
      if(currentRender!==renderId||auth.currentUser?.uid!==user?.uid)return;
      const verified=isVerified(user);
      updateMethods();
      window.dispatchEvent(new CustomEvent("piri-auth-state",{detail:{verified}}));
      account.hidden = !user;
      el("unverified").hidden = !user || verified || !user.email;
      el("user").textContent = user ? user.email || "Conta WhatsApp PiriSismo" : "";
      status(!user ? "Entre ou crie sua conta." : verified
        ? "Conta verificada. Você está conectado!"
        : "Confirme seu acesso para concluir o cadastro.");
    }
    async function apiPost(path,data){
      let response;
      try {response=await fetch(api+path,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(55000)});}
      catch{throw Error("Servidor indisponível. Tente de novo em alguns instantes.");}
      let result;
      try{result=await response.json();}catch{throw Error("Servidor indisponível.");}
      if(!response.ok)throw Error(result.error||"Não foi possível concluir.");
      return result;
    }
    const messages = {
      "auth/invalid-email":"Informe um e-mail válido.",
      "auth/invalid-credential":"E-mail ou senha incorretos.",
      "auth/wrong-password":"E-mail ou senha incorretos.",
      "auth/user-not-found":"E-mail ou senha incorretos.",
      "auth/email-already-in-use":"Já existe uma conta com este e-mail.",
      "auth/weak-password":"Escolha uma senha mais forte (mínimo de 6 caracteres).",
      "auth/operation-not-allowed":"O acesso por e-mail ainda não está disponível.",
      "auth/too-many-requests":"Muitas tentativas. Aguarde e tente novamente.",
      "auth/network-request-failed":"Falha de conexão. Verifique a internet.",
      "auth/unauthorized-domain":"O administrador precisa autorizar o domínio no Firebase."
    };
    let busy = false;
    async function run(action) {
      if (busy) return;
      busy = true;
      const buttons = panel.querySelectorAll("button");
      buttons.forEach(button => button.disabled = true);
      try { await action(); }
      catch (error) {
        status(messages[error.code] || (method==="wa" && !error.code ? error.message : "Não foi possível concluir. Tente novamente."));
      } finally {
        busy = false;
        buttons.forEach(button => button.disabled = false);
        updateMethods();
      }
    }
    onAuthStateChanged(auth, render, () => status("Não foi possível verificar sua sessão."));
    panel.querySelectorAll("button").forEach(button => button.disabled = false);
    updateMethods();
    el("method-email").onclick=()=>{method="email";clearChallenge();status("Entre com e-mail ou crie uma conta.");};
    el("method-wa").onclick=()=>{method="wa";updateMethods();status("Use seu próprio número para entrar com WhatsApp.");};
    el("wa-number").addEventListener("input",clearChallenge);
    el("wa-send").onclick=()=>{
      if(!waAvailable||!el("wa-number").reportValidity()||!el("wa-consent").reportValidity())return;
      const number=el("wa-number").value.replace(/[\s()-]/g,"");
      if(!/^\+[1-9]\d{9,14}$/.test(number)){status("Informe DDI e DDD, por exemplo +55 seguido do seu número.");return;}
      run(async()=>{
        clearChallenge();
        const r=await apiPost("/api/auth/whatsapp/start",{number,consent:el("wa-consent").checked});
        challenge=r.challenge;
        el("wa-codebox").hidden=false;
        el("wa-code").required=true;
        status("Solicitação de código aceita. Abra o WhatsApp e digite os seis dígitos recebidos.");
      });
    };
    waForm.addEventListener("submit",event=>{
      event.preventDefault();
      if(!challenge||!waAvailable||!waForm.reportValidity())return;
      run(async()=>{
        const r=await apiPost("/api/auth/whatsapp/verify",{challenge,code:el("wa-code").value.trim()});
        const result=await signInWithCustomToken(auth,r.token);
        clearChallenge();
        el("wa-number").value="";
        el("wa-consent").checked=false;
        await render(result.user);
      });
    });
    fetch(api+"/api/auth-policy",{cache:"no-store",signal:AbortSignal.timeout(15000)})
      .then(r=>r.ok?r.json():null).then(p=>{
        waAvailable=p?.whatsappEnabled===true;
        el("wa-availability").textContent=waAvailable?"Código válido por 5 minutos.":"WhatsApp ainda não ativado no servidor. O e-mail continua disponível.";
        updateMethods();
      }).catch(()=>{el("wa-availability").textContent="Servidor indisponível. Use e-mail ou tente mais tarde.";updateMethods();});
    if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => window.dispatchEvent(new CustomEvent("piri-auth-state",{detail:{verified:isVerified(auth.currentUser)}})), {once:true});
    form.addEventListener("submit", event => {
      event.preventDefault();
      run(async () => {
        const result = await signInWithEmailAndPassword(auth, email(), password());
        el("password").value = "";
        await render(result.user);
      });
    });
    el("register").addEventListener("click", () => {
      if (!form.reportValidity()) return;
      if (password().length < 6) { status("A senha deve ter pelo menos 6 caracteres."); return; }
      run(async () => {
        const result = await createUserWithEmailAndPassword(auth, email(), password());
        el("password").value = "";
        render(result.user);
        await sendEmailVerification(result.user);
        status("Enviamos um link de confirmação. Confira sua caixa de entrada e spam.");
      });
    });
    el("reset").addEventListener("click", () => {
      if (!el("email").reportValidity()) return;
      run(async () => {
        try { await sendPasswordResetEmail(auth, email()); }
        catch (error) { if (error.code !== "auth/user-not-found") throw error; }
        status("Se houver uma conta com este e-mail, você receberá um link para redefinir a senha.");
      });
    });
    el("resend").addEventListener("click", () => run(async () => {
      if (!auth.currentUser) return;
      await sendEmailVerification(auth.currentUser);
      status("Link de confirmação reenviado.");
    }));
    el("check").addEventListener("click", () => run(async () => {
      if (!auth.currentUser) return;
      await reload(auth.currentUser);
      await auth.currentUser.getIdToken(true);
      await render(auth.currentUser);
    }));
    el("logout").addEventListener("click", () => run(async () => {
      await signOut(auth);
      status("Você saiu da sua conta.");
    }));
  } catch (error) {
    status("Não foi possível carregar a autenticação. Recarregue a página quando estiver conectado à internet.");
  }
})();
