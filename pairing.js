(() => {
  const API="https://piri-sismo.onrender.com";
  const SERVICE="a1f38e01-6b52-4b14-a837-5e9296d87001";
  const CONFIG="a1f38e03-6b52-4b14-a837-5e9296d87001";
  const STATUS="a1f38e04-6b52-4b14-a837-5e9296d87001";
  const section=document.createElement("section");section.id="piri-pairing";
  section.innerHTML=`<h2>Vincular meu ESP32-C3</h2>
    <p>Entre com seu e-mail confirmado e ligue o PiriSismo. O aparelho receberá uma chave própria; sua senha de login não será enviada.</p>
    <button id="pair-find" type="button">Encontrar e parear por Bluetooth</button>
    <button id="pair-disconnect" type="button">Desconectar Bluetooth</button>
    <p id="pair-status" role="status" aria-live="polite">Aguardando aparelho.</p>
    <form id="pair-form" hidden>
      <style>#piri-pairing [hidden]{display:none!important}#pair-form label{display:block;margin:12px 0}#pair-form input,#pair-form select{max-width:100%;width:350px;padding:11px;border-radius:8px;background:#090d20;color:#edf0ff;border:1px solid #50387b}</style>
      <label>Estação <select id="pair-station"><option value="">Criar nova estação</option></select></label>
      <div id="pair-new">
        <label>Nome do aparelho <input id="pair-name" maxlength="60" value="Meu PiriSismo"></label>
        <label>Cidade (opcional) <input id="pair-city" maxlength="80"></label>
        <label>Latitude aproximada <input id="pair-lat" type="number" min="-90" max="90" step="0.1"></label>
        <label>Longitude aproximada <input id="pair-lon" type="number" min="-180" max="180" step="0.1"></label>
        <button id="pair-location" type="button">Usar minha localização aproximada</button>
        <p>Somente região aproximada (0,1 grau) será publicada no globo.</p>
      </div>
      <label>Wi-Fi 2,4 GHz <input id="pair-ssid" required maxlength="32" autocomplete="off"></label>
      <label>Senha do Wi-Fi <input id="pair-wifi" type="password" maxlength="64" autocomplete="off"></label>
      <p>Os dados do Wi-Fi ficam no aparelho e passam apenas pela conexão Bluetooth protegida pelo PIN. Não vão para o servidor.</p>
      <button id="pair-send" type="submit">Vincular à minha conta e enviar configuração</button>
    </form>
    <p id="pair-result"></p>`;
  document.getElementById("piri-auth")?.after(section);
  if(!section.isConnected)document.querySelector("main").prepend(section);
  const el=id=>document.getElementById("pair-"+id), status=t=>{el("status").textContent=t;};
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  let dev,config,state,pending,busy=false,generation=0;
  const form=el("form");
  const auth=()=>window.PiriAuth?.verified();
  function reset(clearPending=true){
    generation++;const current=dev;dev=config=state=null;
    if(current?.gatt?.connected)current.gatt.disconnect();
    form.hidden=true;el("wifi").value="";
    if(clearPending)pending=null;
  }
  async function request(path,token,options={}){
    const r=await fetch(API+path,{...options,cache:"no-store",headers:{Authorization:"Bearer "+token,...options.headers}});
    const data=await r.json();
    if(!r.ok)throw Error(data.error||"Servidor indisponível.");
    return data;
  }
  async function checkPolicy(){
    const r=await fetch(API+"/api/auth-policy",{cache:"no-store"});
    if(!r.ok)throw Error("O servidor Render ainda precisa ser atualizado.");
    const d=await r.json();
    if(d.pairingVersion!==1||!d.ownerRequired)throw Error("O servidor Render ainda precisa ser atualizado.");
  }
  const readStatus=async()=>decoder.decode(await state.readValue());
  el("station").onchange=()=>{el("new").hidden=!!el("station").value;};
  el("location").onclick=()=>{
    if(!navigator.geolocation){status("Informe coordenadas aproximadas manualmente.");return;}
    navigator.geolocation.getCurrentPosition(p=>{el("lat").value=(Math.round(p.coords.latitude*10)/10).toFixed(1);el("lon").value=(Math.round(p.coords.longitude*10)/10).toFixed(1);status("Localização arredondada. Confira e complete o Wi-Fi.");},()=>status("Localização indisponível. Digite coordenadas da região."),{enableHighAccuracy:false,timeout:12000});
  };
  el("disconnect").onclick=()=>{reset();status("Bluetooth desconectado.");};
  window.addEventListener("piri-auth-state",e=>{if(!e.detail.verified)reset();});
  el("find").onclick=async()=>{
    if(busy)return;
    if(!auth()){status("Entre na sua conta PiriSismo e confirme seu e-mail primeiro.");document.getElementById("piri-auth")?.scrollIntoView();return;}
    if(!navigator.bluetooth){status("Use Chrome no Android ou outro navegador com Bluetooth Web.");return;}
    reset(false);busy=true;el("result").textContent="";
    const g=generation;
    try{
      status("Escolha o PiriSismo. O celular poderá solicitar o PIN de seis dígitos exibido no OLED.");
      const found=await navigator.bluetooth.requestDevice({filters:[{services:[SERVICE]}],optionalServices:[SERVICE]});
      if(g!==generation)return;
      dev=found;
      if(pending&&pending.device!==found.id)pending=null;
      found.addEventListener("gattserverdisconnected",()=>{if(dev===found){reset(false);status("Bluetooth desconectado. Se já foi configurado, consulte a estação online.");}});
      const server=await found.gatt.connect();
      if(g!==generation){found.gatt.disconnect();return;}
      const svc=await server.getPrimaryService(SERVICE);
      config=await svc.getCharacteristic(CONFIG);
      state=await svc.getCharacteristic(STATUS);
      const s=await readStatus();
      if(g!==generation||!auth())return;
      if(s==="LOCKED"||s==="SAVED"){status("Este ESP32 já foi configurado. Para alterar o Wi-Fi, faça reset físico da configuração pelo USB.");if(pending?.device===found.id){el("result").textContent="Estação: "+pending.id;pending=null;}return;}
      if(s==="EXPIRED")throw Error("Tempo de pareamento expirado. Reinicie o ESP32 e tente novamente.");
      if(s!=="READY"&&s!=="ERROR")throw Error("Este firmware não oferece pareamento compatível.");
      await checkPolicy();
      const token=await window.PiriAuth.token();
      const data=await request("/api/my-stations",token);
      if(g!==generation||!auth())return;
      const select=el("station");select.replaceChildren(new Option("Criar nova estação",""));
      for(const x of data.stations||[])select.add(new Option(x.name+" • "+x.id,x.id));
      if(pending&&pending.choice)select.value=pending.choice;
      el("new").hidden=!!select.value;
      form.hidden=false;status("Aparelho encontrado e pareado. Configure o Wi-Fi.");
    }catch(e){if(g===generation){reset(false);status(e?.name==="NotFoundError"?"Seleção cancelada ou firmware sem pareamento.":(e.message||"Erro no pareamento."));}}
    finally{busy=false;}
  };
  const frame=async bytes=>{
    // Pacotes de no máximo 20 bytes funcionam com o MTU BLE padrão.
    await config.writeValueWithResponse(Uint8Array.of(0));
    for(let offset=0;offset<bytes.length;offset+=19){const chunk=bytes.slice(offset,offset+19),packet=new Uint8Array(1+chunk.length);packet[0]=1;packet.set(chunk,1);await config.writeValueWithResponse(packet);}
    await config.writeValueWithResponse(Uint8Array.of(2));
  };
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    if(!auth()||!dev?.gatt?.connected||!config){status("Entre na conta e pareie o aparelho novamente.");return;}
    const ssid=el("ssid").value,wifi=el("wifi").value;
    if(!ssid||encoder.encode(ssid).length>32||encoder.encode(wifi).length>64||(wifi&&encoder.encode(wifi).length<8)){status("Confira o nome e a senha do Wi-Fi.");return;}
    const choice=el("station").value, name=el("name").value.trim(), city=el("city").value.trim(),lat=Number(el("lat").value),lon=Number(el("lon").value);
    if(!choice&&(!el("lat").value||!el("lon").value||!Number.isFinite(lat)||!Number.isFinite(lon)||name.length<2)){status("Informe o nome e as coordenadas aproximadas da estação.");return;}
    if(pending&&(pending.device!==dev.id||pending.choice!==choice)){status("Uma chave já foi emitida neste pareamento. Use a mesma estação ou desconecte para reiniciar.");return;}
    if(choice&&!pending&&!confirm("Substituir a chave desta estação? O aparelho que usava a chave anterior deixará de transmitir."))return;
    busy=true;el("send").disabled=true;const g=generation,did=dev.id;
    try{
      status("Validando a conta e preparando a chave individual...");
      await checkPolicy();const identity=await window.PiriAuth.token();
      if(!pending){const d=choice?await request("/api/stations/"+encodeURIComponent(choice)+"/rekey",identity,{method:"POST"}):await request("/api/stations",identity,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,city,lat:Math.round(lat*10)/10,lon:Math.round(lon*10)/10})});
        if(g!==generation||!auth())throw Error("Conexão encerrada. A estação pode ser recuperada pela lista da sua conta.");
        if(!/^PS-\d{6,}$/.test(d.id)||!/^([a-f0-9]{48})$/.test(d.token))throw Error("Resposta de chave inválida.");
        pending={device:did,choice,id:d.id,token:d.token};
      }
      if(g!==generation||!auth())throw Error("Entre e pareie novamente.");
      const id=pending.id,bytes=encoder.encode(JSON.stringify({v:1,id,token:pending.token,ssid,wifi}));
      if(bytes.length>512)throw Error("Configuração muito longa.");
      status("Enviando a configuração pela conexão Bluetooth protegida...");
      await frame(bytes);
      const result=await readStatus();
      if(result!=="SAVED")throw Error("O aparelho não confirmou que salvou a configuração. Tente novamente.");
      pending=null;el("wifi").value="";form.hidden=true;
      el("result").textContent="Configuração salva no aparelho "+id+". Aguarde o Wi-Fi e confira se aparece online no globo.";
      status("Pareamento concluído. O ESP32 reiniciará para acessar a internet.");
      if(window.PiriNetworkRefresh)window.PiriNetworkRefresh();
    }catch(e){if(g===generation)status(e.message||"Falha no envio. Tente novamente.");}
    finally{busy=false;el("send").disabled=false;}
  };
})();