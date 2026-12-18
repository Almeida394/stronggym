/* Strongym — Assistente de treino e nutrição.
   O cliente conversa com o Claude sobre treino e alimentação. O pedido vai para backend/api/index.php/assistant,
   que tem a chave da API (ficheiro .env) e as instruções do assistente (backend/assistant-ai.json).
   Com cada pergunta segue um resumo do cliente tirado do My Plan (objetivo, calorias, dieta, alergias…), porque o
   My Plan vive neste navegador. A conversa fica só nesta janela (sessionStorage) e apaga-se ao terminar a sessão.
   No site online (GitHub Pages, telemóvel e apps) não há servidor PHP: o pedido segue para o servidor intermédio
   (STRONGGYM_ASSISTANT_URL em config.js, assistant-proxy/ no repositório), que é quem tem a chave. */
'use strict';
const AS={messages:[],busy:false,error:'',draft:'',owner:null,focus:false,delay:350};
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

/* Resumo do cliente para o assistente: o My Plan (incluindo os treinos e as refeições) e o último peso registado. O servidor valida tudo. */
function asContext(){
  const ctx={};
  try{
    if(typeof mpLoad==='function'){
      const saved=mpLoad();
      if(saved.profile&&saved.goalText&&saved.where){
        const where=mpWhere(saved),plan=mpPlan(saved,0),r=plan.r,m=plan.met;
        const pt=(group,key)=>(MP_LABEL[group]?.[key]||[key])[0];
        ctx.goal=pt('goal',r.goal);
        if(r.level)ctx.level=pt('level',r.level);
        ctx.place=where?.place;
        ctx.days=r.days||plan.training.length;
        ctx.kcal=m.kcal;ctx.protein=m.protein;
        if(r.diet?.length)ctx.diet=r.diet.map(k=>pt('diet',k)).join(', ');
        if(r.allergies?.length)ctx.allergies=r.allergies.map(k=>pt('allergy',k)).join(', ');
        /* O plano de treino e as refeições, para o assistente os poder melhorar. */
        ctx.training=plan.training.map(d=>`${d.day}: ${d.title} (${d.where}). ${d.items.filter(x=>!x.finisher).map(x=>`${x.name} ${x.sets}${x.reps}`).join(', ')}`);
        ctx.meals=plan.nutrition.map(m=>`${m.label} ${m.time}: cerca de ${m.kcal} kcal e ${m.protein} g de proteína`);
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
  asL('Tenho vontade de comer pizza: faz uma versão saudável','I really want pizza: make a healthy version'),
  asL('Melhora o meu plano de treino','Improve my training plan'),
  asL('Quero treinar 4 dias por semana','I want to train 4 days a week'),
  asL('Apetece-me um gelado que caiba nas minhas metas','I fancy an ice cream that fits my goals'),
  asL('Como perco a barriga?','How do I lose belly fat?'),
  asL('Quanta proteína devo comer?','How much protein should I eat?')
];

function assistantPage(){
  asLoad();
  const on=asOn(),admin=state?.user?.role==='admin';
  const head=heading(asL('Assistente','Assistant')+'<span class="pink">.</span>',
    asL('Fala com o teu assistente de fitness e nutrição: pede-lhe refeições saudáveis e treinos melhores.','Talk to your fitness and nutrition assistant: ask for healthy meals and better workouts.'),
    AS.messages.length?`<button class="btn btn-outline" data-action="as-new">${icon('plus')}${asL('Nova conversa','New conversation')}</button>`:'',
    asL('O TEU AJUDANTE DE TREINO','YOUR TRAINING HELPER'));
  const hint=admin?' '+(asDemo()
    ?asL('Para ligar a IA, instala o servidor intermédio (pasta <b>assistant-proxy</b>) e escreve o endereço dele em <b>STRONGGYM_ASSISTANT_URL</b>, no ficheiro <b>frontend/config.js</b> (passos no README).','To turn the AI on, set up the intermediate server (<b>assistant-proxy</b> folder) and write its address in <b>STRONGGYM_ASSISTANT_URL</b> in <b>frontend/config.js</b> (steps in the README).')
    :asL('Para ligar a IA, escreve <b>ANTHROPIC_API_KEY=sk-ant-…</b> no ficheiro <b>.env</b> (na pasta do projeto) e recarrega a página.','To turn the AI on, write <b>ANTHROPIC_API_KEY=sk-ant-…</b> in the <b>.env</b> file (in the project folder) and reload the page.'))
    +' '+asL('Só os administradores veem esta nota.','Only administrators see this note.'):'';
  const mode=on?'':`<div class="as-mode" role="note">${icon('info')}<span><b>${asL('Modo básico','Basic mode')}:</b> ${asL('torno saudáveis as refeições que te apetecem, melhoro o teu plano de treino e respondo às dúvidas mais comuns. Com a IA ligada respondo a qualquer pergunta.','I make the meals you crave healthy, improve your training plan and answer the most common questions. With the AI turned on I answer any question.')}${hint}</span></div>`;
  const bot=(html,extra='')=>`<div class="as-msg as-bot"><span class="as-avatar" aria-hidden="true">${icon('message')}</span><div class="as-col"><div class="as-bubble">${html}</div>${extra}</div></div>`;
  const lastIndex=AS.messages.length-1;
  const buttons=(m,i)=>i===lastIndex&&!AS.busy&&m.actions&&m.actions.length?`<div class="as-actions">${m.actions.map((a,n)=>`<button type="button" class="as-action" data-action="as-do" data-i="${i}" data-n="${n}">${e(a.label)}</button>`).join('')}</div>`:'';
  const thread=AS.messages.map((m,i)=>m.role==='user'
    ?`<div class="as-msg as-user"><div class="as-bubble">${e(m.content).replace(/\n/g,'<br>')}</div></div>`
    :bot(asFormat(m.content),buttons(m,i))).join('');
  const greeting=AS.messages.length?'':bot(`<p>${asL('Olá! Sou o assistente de treino e nutrição da Strongym. Posso tornar saudável uma refeição que te apetece, melhorar o teu plano de treino (em casa ou no ginásio) e tirar dúvidas de ginásio e de nutrição.','Hi! I am the Strongym training and nutrition assistant. I can make a meal you crave healthy, improve your training plan (at home or at the gym) and answer gym and nutrition questions.')}</p>`);
  const ideas=AS.messages.length||AS.busy?'':`<div class="as-ideas" aria-label="${asL('Sugestões','Suggestions')}">${asIdeas().map(t=>`<button type="button" class="as-idea" data-action="as-suggest" data-text="${e(t)}">${e(t)}</button>`).join('')}</div>`;
  const typing=AS.busy?`<div class="as-msg as-bot"><span class="as-avatar" aria-hidden="true">${icon('message')}</span><div class="as-bubble as-typing" role="status" aria-label="${asL('A escrever…','Typing…')}"><span></span><span></span><span></span></div></div>`:'';
  const error=AS.error?`<div class="notice-box as-error" role="alert">${icon('info')}<span>${e(SG.t(AS.error))}</span><button type="button" class="btn btn-outline" data-action="as-retry">${asL('Tentar de novo','Try again')}</button></div>`:'';
  return `${head}<section class="panel as-chat">
  ${mode}<div class="as-thread" id="as-thread" aria-live="polite" aria-label="${asL('Conversa com o assistente','Conversation with the assistant')}">${greeting}${thread}${typing}</div>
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
  if(!text||AS.busy)return;
  if(text.length>AS_MAX_CHARS){AS.error=asL('A mensagem é demasiado longa.','The message is too long.');render();return;}
  AS.messages.push({role:'user',content:text});
  AS.messages=AS.messages.slice(-AS_KEEP);
  AS.draft='';
  await asRequest();
}

/* Quem responde: o modo básico (sem IA) ou a IA. O que muda o plano de treino ("quero 4 dias", "foco em glúteos") faz-se sempre
   aqui, com ou sem IA, porque é o My Plan que se altera. */
function asRoute(text){
  if(!asOn())return 'local';
  try{const c=alPlan();if(c&&alTalksTraining(alNorm(text))&&alPlanRequest(text,c.saved.profile))return 'local';}catch(_){/* segue para a IA */}
  return 'ai';
}
function asLastCraving(){for(let i=AS.messages.length-1;i>=0;i--)if(AS.messages[i].craving)return AS.messages[i].craving;return null;}
/* Depois de uma resposta da IA sobre o plano de treino, junta os botões que aplicam ajustes ao My Plan. */
function asPlanButtons(text){try{if(alWantsReview(alNorm(text))&&alPlan())return alReview().actions||[];}catch(_){/* sem botões */}return [];}

/* Pede a resposta à última mensagem do cliente (também usada em "Tentar de novo", sem duplicar a mensagem). */
async function asRequest(){
  const last=AS.messages.at(-1);
  if(AS.busy||!last||last.role!=='user')return;
  const owner=AS.owner,route=asRoute(last.content);
  AS.busy=true;AS.error='';asSave();render();
  try{
    let msg;
    if(route==='local'){
      if(AS.delay)await new Promise(r=>setTimeout(r,AS.delay));
      const out=alReply(last.content,asLastCraving());
      msg={role:'assistant',content:out.reply};
      if(out.actions&&out.actions.length)msg.actions=out.actions;
      if(out.craving)msg.craving=out.craving;
    }else{
      const out=await asCall({messages:AS.messages.slice(-AS_SEND).map(m=>({role:m.role,content:m.content})),context:asContext(),lang:SG.lang});
      const reply=String(out?.reply||'').trim();
      if(!reply)throw new Error(asL('O assistente não respondeu. Tenta novamente.','The assistant did not answer. Try again.'));
      msg={role:'assistant',content:reply};
      const buttons=asPlanButtons(last.content);
      if(buttons.length)msg.actions=buttons;
    }
    if(AS.owner===owner)AS.messages=[...AS.messages,msg].slice(-AS_KEEP);
  }catch(err){
    if(AS.owner===owner)AS.error=err?.message||asL('Não foi possível falar com o assistente.','Could not reach the assistant.');
  }
  AS.busy=false;AS.focus=true;
  if(AS.owner===owner)asSave();
  render();
}

/* Um botão por baixo de uma resposta: ajusta o My Plan, desfaz, abre o My Plan ou envia uma frase. */
function asDo(i,n){
  const m=AS.messages[i],a=m&&m.actions&&m.actions[n];
  if(!a||AS.busy)return;
  if(a.act==='go:my_plan'){navigate('my_plan');return;}
  if(a.act.startsWith('say:')){asSend(a.act.slice(4));return;}
  const out=alAct(a.act,a.snap);
  if(!out)return;
  const reply={role:'assistant',content:out.reply};
  if(out.actions&&out.actions.length)reply.actions=out.actions;
  AS.messages=[...AS.messages,{role:'user',content:a.label},reply].slice(-AS_KEEP);
  AS.error='';asSave();AS.focus=false;render();
}

function asHandleAction(action,el){
  if(action==='as-new'){AS.messages=[];AS.error='';AS.draft='';asSave();AS.focus=true;render();}
  else if(action==='as-retry')asRequest();
  else if(action==='as-suggest')asSend(el.dataset.text);
  else if(action==='as-do')asDo(Number(el.dataset.i),Number(el.dataset.n));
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
