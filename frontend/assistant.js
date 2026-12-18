/* Strongym — Assistente de treino e nutrição.
   O cliente conversa com o Claude sobre treino e alimentação. O pedido vai para backend/api/index.php/assistant,
   que tem a chave da API (ficheiro .env) e as instruções do assistente (backend/assistant-ai.json).
   Com cada pergunta segue um resumo do cliente tirado do My Plan (objetivo, calorias, dieta, alergias…), porque o
   My Plan vive neste navegador. A conversa fica só nesta janela (sessionStorage) e apaga-se ao terminar a sessão.
   No site online (GitHub Pages, telemóvel e apps) não há servidor PHP: o pedido segue para o servidor intermédio
   (STRONGGYM_ASSISTANT_URL em config.js, assistant-proxy/ no repositório), que é quem tem a chave. */
'use strict';
const AS={messages:[],busy:false,error:'',draft:'',owner:null,focus:false};
const AS_KEEP=30;        // mensagens que ficam guardadas
const AS_SEND=12;        // últimas mensagens enviadas ao assistente
const AS_MAX_CHARS=2000; // o servidor recusa mensagens maiores
const asL=(pt,en)=>SG.L(pt,en);
const asOwner=()=>state?.user?.id||'guest';
const asKey=()=>'stronggym-assistant-'+asOwner();
function asStore(){try{return sessionStorage;}catch(_){return null;}}
const asDemo=()=>typeof isDemo!=='undefined'&&isDemo===true;
/* Está ligado? Com o backend, pergunta ao servidor (chave no .env); online, precisa do endereço do servidor intermédio. */
const asOn=()=>asDemo()?!!window.STRONGGYM_ASSISTANT_URL:!!state?.assistantAi;
const asValid=m=>m&&(m.role==='user'||m.role==='assistant')&&typeof m.content==='string'&&m.content.trim()!=='';

/* Carrega a conversa de quem está com a sessão iniciada (cada conta tem a sua). */
function asLoad(){
  if(AS.owner===asOwner())return;
  AS.owner=asOwner();AS.messages=[];AS.error='';AS.draft='';AS.busy=false;
  try{const list=JSON.parse(asStore()?.getItem(asKey())||'[]');if(Array.isArray(list))AS.messages=list.filter(asValid).slice(-AS_KEEP);}catch(_){AS.messages=[];}
}
function asSave(){try{asStore()?.setItem(asKey(),JSON.stringify(AS.messages.slice(-AS_KEEP)));}catch(_){}}
/* Terminar ou iniciar sessão: a conversa não fica para a pessoa seguinte. */
function asReset(){try{asStore()?.removeItem(asKey());}catch(_){}AS.messages=[];AS.error='';AS.draft='';AS.busy=false;AS.owner=null;}

/* Resumo do cliente para o assistente: o My Plan e o último peso registado. Tudo em português (o servidor valida). */
function asContext(){
  const ctx={};
  try{
    if(typeof mpLoad==='function'){
      const saved=mpLoad();
      if(saved.profile&&saved.goalText&&saved.where){
        const where=mpWhere(saved),plan=mpBuild(saved.profile,saved.goalText,saved.override,where,0),r=plan.r,m=plan.met;
        const pt=(group,key)=>(MP_LABEL[group]?.[key]||[key])[0];
        ctx.goal=pt('goal',r.goal);
        if(r.level)ctx.level=pt('level',r.level);
        ctx.place=where?.place;
        ctx.days=r.days||plan.training.length;
        ctx.kcal=m.kcal;ctx.protein=m.protein;
        if(r.diet?.length)ctx.diet=r.diet.map(k=>pt('diet',k)).join(', ');
        if(r.allergies?.length)ctx.allergies=r.allergies.map(k=>pt('allergy',k)).join(', ');
        const p=saved.profile;
        ctx.age=Number(p.age);ctx.sex=p.sex;ctx.height=Number(p.height);ctx.weight=Number(p.weight);
      }
    }
    const last=state?.progress?.at?.(-1)?.weight;
    if(last)ctx.weight=Number(last);
  }catch(_){/* sem resumo: o assistente responde na mesma */}
  return ctx;
}

/* Texto da resposta -> HTML seguro: escapa tudo e só aceita parágrafos, listas e negrito. */
function asFormat(text){
  const inline=s=>e(s).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>');
  const bullet=/^\s*(?:[-*•]|\d+[.)])\s+/;
  return String(text||'').replace(/\r/g,'').trim().split(/\n{2,}/).filter(Boolean).map(block=>{
    const lines=block.split('\n').map(l=>l.replace(/^#{1,4}\s+(.*)$/,'**$1**'));
    if(lines.every(l=>bullet.test(l))){
      const tag=/^\s*\d/.test(lines[0])?'ol':'ul';
      return `<${tag}>${lines.map(l=>`<li>${inline(l.replace(bullet,''))}</li>`).join('')}</${tag}>`;
    }
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}

const asIdeas=()=>[
  asL('Que treino posso fazer hoje?','What workout can I do today?'),
  asL('Dá-me ideias de lanches com muita proteína.','Give me high-protein snack ideas.'),
  asL('Como sei se estou a comer o suficiente?','How do I know if I am eating enough?'),
  asL('Quanto devo descansar entre treinos?','How long should I rest between workouts?')
];

function assistantPage(){
  asLoad();
  const on=asOn(),admin=state?.user?.role==='admin';
  const head=heading(asL('Assistente','Assistant')+'<span class="pink">.</span>',
    asL('Tira dúvidas de treino e alimentação, com base no teu My Plan.','Ask about training and nutrition, based on your My Plan.'),
    on&&AS.messages.length?`<button class="btn btn-outline" data-action="as-new">${icon('plus')}${asL('Nova conversa','New conversation')}</button>`:'',
    asL('O TEU AJUDANTE DE TREINO','YOUR TRAINING HELPER'));
  if(!on){
    return `${head}<section class="panel as-off">${icon('info')}<div><h2>${asL('O assistente ainda não está ligado','The assistant is not turned on yet')}</h2><p class="small muted">${admin
      ?(asDemo()
        ?asL('Para o ligar, instala o servidor intermédio (pasta <b>assistant-proxy</b>) e escreve o endereço dele em <b>STRONGGYM_ASSISTANT_URL</b>, no ficheiro <b>frontend/config.js</b>. Os passos estão no README. Só os administradores veem esta nota.','To turn it on, set up the intermediate server (<b>assistant-proxy</b> folder) and write its address in <b>STRONGGYM_ASSISTANT_URL</b>, in <b>frontend/config.js</b>. The steps are in the README. Only administrators see this note.')
        :asL('Para o ligar, escreve <b>ANTHROPIC_API_KEY=sk-ant-…</b> no ficheiro <b>.env</b> (na pasta do projeto) e recarrega a página. Só os administradores veem esta nota.','To turn it on, write <b>ANTHROPIC_API_KEY=sk-ant-…</b> in the <b>.env</b> file (in the project folder) and reload the page. Only administrators see this note.'))
      :asL('Esta funcionalidade ainda não está disponível. Fala com a equipa da Strongym.','This feature is not available yet. Talk to the Strongym team.')}</p></div></section>`;
  }
  const bot=html=>`<div class="as-msg as-bot"><span class="as-avatar" aria-hidden="true">${icon('message')}</span><div class="as-bubble">${html}</div></div>`;
  const thread=AS.messages.map(m=>m.role==='user'
    ?`<div class="as-msg as-user"><div class="as-bubble">${e(m.content).replace(/\n/g,'<br>')}</div></div>`
    :bot(asFormat(m.content))).join('');
  const greeting=AS.messages.length?'':bot(`<p>${asL('Olá! Sou o assistente de treino e nutrição da Strongym. Pergunta-me o que quiseres sobre exercícios, refeições, calorias ou recuperação.','Hi! I am the Strongym training and nutrition assistant. Ask me anything about exercise, meals, calories or recovery.')}</p>`);
  const ideas=AS.messages.length||AS.busy?'':`<div class="as-ideas" aria-label="${asL('Sugestões','Suggestions')}">${asIdeas().map(t=>`<button type="button" class="as-idea" data-action="as-suggest" data-text="${e(t)}">${e(t)}</button>`).join('')}</div>`;
  const typing=AS.busy?`<div class="as-msg as-bot"><span class="as-avatar" aria-hidden="true">${icon('message')}</span><div class="as-bubble as-typing" role="status" aria-label="${asL('A escrever…','Typing…')}"><span></span><span></span><span></span></div></div>`:'';
  const error=AS.error?`<div class="notice-box as-error" role="alert">${icon('info')}<span>${e(SG.t(AS.error))}</span><button type="button" class="btn btn-outline" data-action="as-retry">${asL('Tentar de novo','Try again')}</button></div>`:'';
  return `${head}<section class="panel as-chat">
  <div class="as-thread" id="as-thread" aria-live="polite" aria-label="${asL('Conversa com o assistente','Conversation with the assistant')}">${greeting}${thread}${typing}</div>
  ${error}${ideas}
  <form class="as-form" data-form="assistant.send"><label class="sr-only" for="as-input">${asL('A tua pergunta','Your question')}</label><textarea id="as-input" name="text" rows="2" maxlength="${AS_MAX_CHARS}" required ${AS.busy?'disabled':''} placeholder="${asL('Escreve a tua pergunta…','Write your question…')}">${e(AS.draft)}</textarea><button class="btn btn-primary" type="submit" ${AS.busy?'disabled':''}>${icon('arrow')}${asL('Enviar','Send')}</button></form>
  <p class="small muted as-note">${asL('As respostas são orientações gerais e não substituem um médico, um nutricionista ou um treinador. O assistente usa os dados do teu My Plan.','Answers are general guidance and do not replace a doctor, a dietitian or a trainer. The assistant uses your My Plan data.')}</p>
  </section>`;
}

/* Pedido ao assistente: com o backend vai para a API PHP (sessão e CSRF); online vai para o servidor intermédio. */
async function asCall(payload){
  if(!asDemo())return api.request('/api/assistant',payload);
  let res;
  try{res=await fetch(window.STRONGGYM_ASSISTANT_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit'});}
  catch(_){throw new Error(asL('Sem ligação ao assistente. Tenta novamente.','Cannot reach the assistant. Try again.'));}
  let data=null;try{data=await res.json();}catch(_){data=null;}
  if(!res.ok||!data)throw new Error(data?.error||asL('O assistente não respondeu. Tenta novamente.','The assistant did not answer. Try again.'));
  return data;
}

async function asSend(text){
  asLoad();
  text=String(text||'').trim();
  if(!text||AS.busy||!asOn())return;
  if(text.length>AS_MAX_CHARS){AS.error=asL('A mensagem é demasiado longa.','The message is too long.');render();return;}
  AS.messages.push({role:'user',content:text});
  AS.messages=AS.messages.slice(-AS_KEEP);
  AS.draft='';
  await asRequest();
}

/* Pede a resposta à última mensagem do cliente (também usada em "Tentar de novo", sem duplicar a mensagem). */
async function asRequest(){
  const last=AS.messages.at(-1);
  if(AS.busy||!last||last.role!=='user')return;
  const owner=AS.owner;
  AS.busy=true;AS.error='';asSave();render();
  try{
    const out=await asCall({messages:AS.messages.slice(-AS_SEND),context:asContext(),lang:SG.lang});
    const reply=String(out?.reply||'').trim();
    if(!reply)throw new Error(asL('O assistente não respondeu. Tenta novamente.','The assistant did not answer. Try again.'));
    if(AS.owner===owner)AS.messages=[...AS.messages,{role:'assistant',content:reply}].slice(-AS_KEEP);
  }catch(err){
    if(AS.owner===owner)AS.error=err?.message||asL('Não foi possível falar com o assistente.','Could not reach the assistant.');
  }
  AS.busy=false;AS.focus=true;
  if(AS.owner===owner)asSave();
  render();
}

function asHandleAction(action,el){
  if(action==='as-new'){AS.messages=[];AS.error='';AS.draft='';asSave();AS.focus=true;render();}
  else if(action==='as-retry')asRequest();
  else if(action==='as-suggest')asSend(el.dataset.text);
}
function asHandleSubmit(p){return asSend(p.text);}

/* Depois de desenhar o ecrã: a conversa desce até à última mensagem e o cursor volta à caixa de texto. */
function asAfterRender(){
  const thread=document.getElementById('as-thread');
  if(thread)thread.scrollTop=thread.scrollHeight;
  if(AS.focus){AS.focus=false;const input=document.getElementById('as-input');if(input&&!input.disabled)input.focus({preventScroll:true});}
}

/* Enter envia; Shift+Enter muda de linha. */
if(typeof document!=='undefined'){
  document.addEventListener('keydown',ev=>{
    if(ev.target?.id==='as-input'&&ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ev.preventDefault();ev.target.form?.requestSubmit();}
  });
}
