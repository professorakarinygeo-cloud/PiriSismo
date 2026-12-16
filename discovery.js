(() => {
  const SERVICE = "a1f38e01-6b52-4b14-a837-5e9296d87001";
  const ADC = "a1f38e02-6b52-4b14-a837-5e9296d87001";
  const API = "https://piri-sismo.onrender.com";
  const panel = document.createElement("section");
  panel.innerHTML = `<h2>Encontrar um PiriSismo</h2>
    <p>Consulte estações pela internet ou conecte um ESP32 próximo por Bluetooth. Para publicar dados, vincule uma estação à sua conta abaixo.</p>
    <button id="piri-find-internet">Buscar estações online</button>
    <button id="piri-find-near">Buscar próximas de mim</button>
    <button id="piri-find-ble">Encontrar por Bluetooth</button>
    <button id="piri-find-stop">Desconectar</button>
    <p id="piri-find-status" role="status" aria-live="polite"></p>
    <p id="piri-find-privacy">A busca por proximidade usa uma localização arredondada somente no navegador. Nenhum endereço é enviado.</p>
    <div id="piri-find-list"></div>
    <div class="tile" id="piri-find-monitor" hidden>
      <span id="piri-find-name"></span><strong id="piri-find-value">—</strong><small>ADC • leitura experimental</small>
      <p id="piri-find-time"></p>
    </div>`;
  document.querySelector("main > header").after(panel);
  const el = id => document.getElementById("piri-find-" + id);
  const status = message => { el("status").textContent = message; };
  let device, characteristic, selected, timer, generation = 0;
  let busy = false;
  function stop() {
    generation++;
    if (timer) clearInterval(timer);
    timer = null; selected = null;
    if (characteristic) characteristic.removeEventListener("characteristicvaluechanged", onReading);
    characteristic = null;
    if (device?.gatt?.connected) device.gatt.disconnect();
    device = null;
    el("monitor").hidden = true;
  }
  function show(name, value, time) {
    el("monitor").hidden = false;
    el("name").textContent = name;
    el("value").textContent = Number.isFinite(value) ? value : "—";
    el("time").textContent = time ? "Última leitura: " + new Date(time).toLocaleString("pt-BR") : "Aguardando leitura real.";
  }
  function distance(a,b) {
    const rad = n => n*Math.PI/180;
    const x = Math.sin(rad(b.lat-a.lat)/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lon-a.lon)/2)**2;
    return 6371*2*Math.asin(Math.sqrt(Math.min(1, x)));
  }
  async function stations() {
    const response = await fetch(API+"/api/stations",{cache:"no-store"});
    if(!response.ok) throw Error("Rede indisponível");
    const data = await response.json();
    if(!Array.isArray(data.stations)) throw Error("Resposta inválida");
    return data.stations;
  }
  async function search(location) {
    const g = ++generation;
    el("list").replaceChildren();
    status("Buscando estações na rede...");
    try {
      const items = (await stations()).filter(s=>s.online && Number.isFinite(s.lat) && Number.isFinite(s.lon));
      if(g!==generation)return;
      const ranked = items.map(s=>({s,km:location?distance(location,s):null})).filter(x=>x.km===null||x.km<=100);
      if(location)ranked.sort((a,b)=>a.km-b.km);
      status(ranked.length ? ranked.length+" estação(ões) online encontrada(s)." : "Nenhuma estação online encontrada"+(location?" em até aproximadamente 100 km.":"."));
      for(const {s,km} of ranked.slice(0,50)){
        const b=document.createElement("button");b.type="button";
        b.textContent=s.name+" • "+s.id+(s.city?" • "+s.city:"")+(km===null?"":" • ~"+Math.round(km/10)*10+" km");
        b.onclick=()=>watch(s);
        el("list").append(b);
      }
    }catch(error){if(g===generation)status("Não foi possível consultar a rede. Tente novamente.");}
  }
  function watch(station) {
    stop(); selected=station.id;
    const g=generation;
    status("Acompanhando estação pública "+station.id+" (somente leitura).");
    show(station.name,station.lastValue,station.lastTime);
    const refresh=async()=>{
      try{
        const s=(await stations()).find(x=>x.id===selected);
        if(g!==generation)return;
        if(!s||!s.online){status("Estação offline. Aguardando dados novos.");return;}
        show(s.name,s.lastValue,s.lastTime);
        status("Recebendo dados públicos pela internet.");
      }catch(e){if(g===generation)status("Rede temporariamente indisponível.");}
    };
    timer=setInterval(refresh,5000);
  }
  function onReading(event) {
    const value=event.target.value;
    if(!device?.gatt?.connected||!value||value.byteLength!==2)return;
    const adc=value.getUint16(0,true);
    if(adc>1023)return;
    const time=Date.now();
    show(device.name||"PiriSismo Bluetooth",adc,time);
    window.dispatchEvent(new CustomEvent("pirisismo-ble-sample",{detail:{adc,time}}));
  }
  el("internet").onclick=()=>{if(busy)return;stop();search(null);};
  el("near").onclick=()=>{
    if(busy)return;stop();
    if(!navigator.geolocation){status("Localização indisponível. Use a busca online.");return;}
    const g=generation;
    navigator.geolocation.getCurrentPosition(p=>{
      if(g!==generation)return;
      search({lat:Math.round(p.coords.latitude*10)/10,lon:Math.round(p.coords.longitude*10)/10});
    },()=>{if(g===generation)status("Localização não autorizada. Use a busca online.");},{enableHighAccuracy:false,timeout:12000});
  };
  el("ble").onclick=async()=>{
    if(busy)return;
    if(!navigator.bluetooth){status("Bluetooth Web indisponível. Use Chrome no Android ou navegador compatível.");return;}
    stop();busy=true;
    const g=generation;
    status("Escolha seu PiriSismo na lista do Bluetooth.");
    try{
      const found=await navigator.bluetooth.requestDevice({filters:[{services:[SERVICE]},{namePrefix:"PiriSismo"}],optionalServices:[SERVICE]});
      if(g!==generation)return;
      device=found;
      found.addEventListener("gattserverdisconnected",()=>{if(device===found){stop();status("Bluetooth desconectado.");}});
      const server=await found.gatt.connect();
      const service=await server.getPrimaryService(SERVICE);
      const adc=await service.getCharacteristic(ADC);
      if(g!==generation){found.gatt.disconnect();return;}
      characteristic=adc;
      await adc.startNotifications();
      adc.addEventListener("characteristicvaluechanged",onReading);
      show(found.name||"PiriSismo Bluetooth",null,null);
      status("Bluetooth conectado. Dados locais; a transmissão pública requer uma conta e estação vinculada.");
      try{await adc.readValue();onReading({target:adc});}catch{}
    }catch(e){if(g===generation){stop();status("Conexão Bluetooth não concluída. Ligue o ESP32 com firmware PiriSismo BLE e tente novamente.");}}
    finally{busy=false;}
  };
  el("stop").onclick=()=>{stop();status("Desconectado.");};
})();