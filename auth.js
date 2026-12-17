// PiriSismo — autenticação Firebase (e-mail e senha).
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
      sendEmailVerification, sendPasswordResetEmail, signOut, onAuthStateChanged, reload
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
    window.PiriAuth = {
      verified: () => !!auth.currentUser?.emailVerified,
      token: async () => {
        if (!auth.currentUser?.emailVerified) throw Error("Entre e confirme seu e-mail primeiro.");
        return auth.currentUser.getIdToken();
      }
    };

    function render(user) {
      window.dispatchEvent(new CustomEvent("piri-auth-state",{detail:{verified:!!user?.emailVerified}}));
      form.hidden = !!user;
      account.hidden = !user;
      el("unverified").hidden = !user || user.emailVerified;
      el("user").textContent = user ? user.email || "Conta PiriSismo" : "";
      status(!user ? "Entre ou crie sua conta." : user.emailVerified
        ? "Conta verificada. Você está conectado!"
        : "Confirme seu e-mail para concluir o cadastro.");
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
        status(messages[error.code] || "Não foi possível concluir. Tente novamente.");
      } finally {
        busy = false;
        buttons.forEach(button => button.disabled = false);
      }
    }
    onAuthStateChanged(auth, render, () => status("Não foi possível verificar sua sessão."));
    panel.querySelectorAll("button").forEach(button => button.disabled = false);
    if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => window.dispatchEvent(new CustomEvent("piri-auth-state",{detail:{verified:!!auth.currentUser?.emailVerified}})), {once:true});
    form.addEventListener("submit", event => {
      event.preventDefault();
      run(async () => {
        const result = await signInWithEmailAndPassword(auth, email(), password());
        el("password").value = "";
        render(result.user);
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
      render(auth.currentUser);
    }));
    el("logout").addEventListener("click", () => run(async () => {
      await signOut(auth);
      status("Você saiu da sua conta.");
    }));
  } catch (error) {
    status("Não foi possível carregar o login por e-mail. Recarregue a página quando estiver conectado à internet.");
  }
})();
