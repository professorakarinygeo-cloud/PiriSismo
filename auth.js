// PiriSismo — autenticação Firebase (e-mail e senha).
// Configuração pública do aplicativo Web; não coloque chaves privadas aqui.
(async () => {
  const panel = document.createElement("section");
  panel.id = "piri-auth";
  panel.innerHTML = `
    <style>
      #piri-auth [hidden]{display:none!important}
      #piri-auth form{display:grid;gap:10px;max-width:430px}
      #piri-auth label{display:grid;gap:5px}
      #piri-auth input{width:100%;padding:12px;border:1px solid #50387b;border-radius:10px;background:#090d20;color:#edf0ff;font:inherit}
      #piri-auth button:disabled{opacity:.6;cursor:wait}
      #piri-auth .piri-auth-actions{display:flex;flex-wrap:wrap;gap:5px}
      #piri-auth .piri-auth-actions button{margin:0}
      #piri-auth a{color:#8df5ff}
    </style>
    <h2>Minha conta</h2>
    <p id="piri-auth-status" role="status" aria-live="polite">Conectando ao Firebase...</p>
    <form id="piri-auth-form" hidden>
      <label>E-mail<input id="piri-auth-email" type="email" autocomplete="email" required></label>
      <label>Senha<input id="piri-auth-password" type="password" autocomplete="current-password" required></label>
      <div class="piri-auth-actions">
        <button type="submit">Entrar</button>
        <button type="button" id="piri-auth-register">Criar conta</button>
        <button type="button" id="piri-auth-reset">Esqueci a senha</button>
      </div>
    </form>
    <div id="piri-auth-account" hidden>
      <p id="piri-auth-user"></p>
      <div id="piri-auth-unverified" class="piri-auth-actions" hidden>
        <button type="button" id="piri-auth-resend">Reenviar confirmação</button>
        <button type="button" id="piri-auth-check">Já confirmei</button>
      </div>
      <button type="button" id="piri-auth-logout">Sair</button>
    </div>`;
  const header = document.querySelector("main > header");
  if (header) header.after(panel);
  else document.body.prepend(panel);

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
      "auth/operation-not-allowed":"O provedor e-mail/senha não está ativado no Firebase.",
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
    status("Não foi possível carregar a autenticação. Verifique a internet e recarregue a página.");
  }
})();
