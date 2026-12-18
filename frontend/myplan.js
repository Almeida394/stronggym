/* Strongym — My Plan
   1) dados (idade, sexo, altura, peso) → 2) objetivo escrito livremente → 3) plano de treino e alimentar.
   O texto do objetivo é interpretado localmente (PT e EN) por palavras-chave. O plano fica guardado neste navegador. */
'use strict';
const MP={step:null,override:null};
const mpL=(pt,en)=>SG.L(pt,en);
const mpKey=()=>'stronggym-myplan-'+(state?.user?.id||'guest');
function mpLoad(){try{return JSON.parse(localStorage.getItem(mpKey()))||{};}catch(_){return {};}}
function mpSave(d){try{localStorage.setItem(mpKey(),JSON.stringify(d));}catch(_){}}
const mpNorm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[’']/g,"'");
const mpNum=s=>Number(String(s).replace(',','.'));
const mpRound=(n,step=5)=>Math.max(step,Math.round(n/step)*step);
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const mpFmt=n=>new Intl.NumberFormat(SG.locale(),{maximumFractionDigits:1}).format(n);

/* ---------- Interpretação do objetivo ---------- */
const MP_WORDNUM={um:1,uma:1,one:1,dois:2,duas:2,two:2,tres:3,three:3,quatro:4,four:4,cinco:5,five:5,seis:6,six:6,sete:7,seven:7};
const MP_GOALS={
  lose:/(perder|baixar|tirar|reduzir|queimar|eliminar)\s+(de\s+)?(peso|gordura|barriga|kilos|quilos|kg|\d)|emagrec|secar|perda de peso|lose\s+(some\s+)?(weight|fat|belly|\d)|weight\s*loss|fat\s*loss|burn\s+fat|slim|get\s+lean|cut(ting)?\b|drop\s+\d/,
  gain:/massa\s*(muscular|magra)?|musculo|hipertrofia|crescer|ganhar\s+(peso|\d|kilos|quilos)|aumentar\s+(o\s+)?peso|ficar\s+(maior|grande)|volume|bulk|build\s+muscle|gain\s+(weight|muscle|mass|\d)|muscle|bigger|hypertrophy|mass\b/,
  strength:/\bforca|mais\s+forte|powerlift|levantar\s+mais|strength|stronger|lift\s+(more|heavier)|\b1\s*rm\b|personal\s+record|\bpr\b/,
  endurance:/resistencia|cardio|correr|corrida|maratona|meia.maratona|\d+\s*km|folego|stamina|endurance|\brun(ning)?\b|marathon|\bcycling\b|ciclismo|triatlo|triathlon|aerobic/,
  tone:/tonific|definir|definicao|definido|tonificar|\btone(d)?\b|sculpt|defined|firm/,
  health:/saude|bem.estar|mobilidade|postura|stress|ansiedade|sentir.me\s+melhor|sentir\s+melhor|energia|dormir\s+melhor|health|healthy|wellness|well.being|mobility|posture|feel\s+better|flexib/
};
const MP_FOCUS={
  legs:/perna|coxa|quadricep|\blegs?\b|thigh|quads?\b/,
  glutes:/glute|rabo|nadega|bum\b|booty|butt\b/,
  arms:/braco|bicep|tricep|\barms?\b/,
  abs:/abdomin|abdominais|barriga|six.pack|tanquinho|\babs\b|\bcore\b|belly/,
  /* Sem lookbehind (não funciona no Safari antes do iOS 16.4). "dor nas costas" é tratada como lesão em MP_INJ.back, e o foco nas costas é ignorado nesse caso (ver mpParse). */
  back:/costas(?!\s*(doi|magoad))|dorsal|\bback\s+(muscles|width)|\blats\b/,
  chest:/peito|peitoral|\bchest\b|\bpecs?\b/,
  shoulders:/ombros(?!\s*(doi|magoad))|deltoide|\bshoulders\b(?!\s+(hurt|pain))/
};
const MP_INJ={
  knee:/joelho|knee|menisco|ligamento cruzado|acl\b/,
  back:/dor(es)?\s+(nas|na|de|lombar|nas costas)|lombar|hernia|coluna|ciatica|back\s*(pain|problem|injur)|bad\s+back|lower\s+back|costas\s+(doi|magoad)|sciatica|disc/,
  shoulder:/(dor|lesao|problema|tendinite|luxacao)\w*\s+(no|nos|do|dos|de|ao)?\s*ombro|ombros?\s+(doi|magoad|lesionad)|shoulder\s*(pain|injur|problem|hurt)|rotator|(bad|injured|sore)\s+shoulder|shoulders?\s+hurt/,
  wrist:/pulso|punho|wrist|tunel carpico|carpal/,
  ankle:/tornozelo|ankle|entorse/
};
const MP_ALLERGY={
  nuts:/(alerg\w*|allerg\w*)[^.]*\b(frutos\s+secos|nozes|amendoa|cajus?|avela|nuts?|almond|cashew|walnut|hazelnut)/,
  peanut:/(alerg\w*|allerg\w*)[^.]*\b(amendoim|peanuts?)/,
  shellfish:/(alerg\w*|allerg\w*)[^.]*\b(marisco|camarao|shellfish|shrimp|prawn)/,
  fish:/(alerg\w*|allerg\w*)[^.]*\b(peixe|fish)/,
  egg:/(alerg\w*|allerg\w*)[^.]*\b(ovos?|eggs?)/,
  soy:/(alerg\w*|allerg\w*)[^.]*\b(soja|soy)/,
  dairy:/(alerg\w*|allerg\w*)[^.]*\b(leite|lacticinios|laticinios|milk|dairy)/,
};
const MP_DISLIKE_MAP=[
  [/peixe|fish/,'fish'],[/carne|meat/,'meat'],[/frango|chicken/,'chicken'],[/ovo|egg/,'egg'],[/atum|tuna/,'tuna'],[/salmao|salmon/,'salmon'],[/tofu/,'tofu'],
  [/leite|milk/,'milk'],[/iogurte|yogh?urt/,'yogurt'],[/queijo|cheese/,'cheese'],[/aveia|oat/,'oats'],[/banana/,'banana'],[/brocolos|broccoli/,'broccoli'],
  [/arroz|rice/,'rice'],[/massa|pasta/,'pasta'],[/batata.doce|sweet potato/,'sweetpotato'],[/batata|potato/,'potato'],[/lentilha|lentil/,'lentils'],[/grao|chickpea/,'chickpeas'],
  [/abacate|avocado/,'avocado'],[/peru|turkey/,'turkey'],[/vaca|beef/,'beef'],[/quinoa/,'quinoa'],[/marisco|camarao|shrimp|seafood/,'shellfish'],[/pescada|hake|white fish/,'hake'],[/bacalhau|\bcod\b/,'cod'],[/porco|febras|pork/,'pork'],[/feijao|\bbeans?\b/,'beans'],[/\bpao\b|\bbread\b/,'bread'],
  [/manteiga de amendoim|peanut butter/,'peanut'],[/whey|batido|shake|proteina em po|protein powder/,'whey'],[/cogumelo|mushroom/,'mushroom']
];

function mpParse(text,profile){
  const raw=String(text||''),t=mpNorm(raw),r={goal:null,goals:[],detected:true,target:null,weeks:null,days:null,minutes:null,place:'gym',equipment:[],level:null,focus:[],injuries:[],diet:[],allergies:[],dislikes:[],meals:null};
  const scores={};for(const [k,re] of Object.entries(MP_GOALS)){const m=t.match(new RegExp(re.source,'g'));if(m)scores[k]=m.length;}
  /* peso alvo */
  const kg='(\\d+(?:[.,]\\d+)?)\\s*(kg|kilos?|quilos?|kgs)';
  let m;
  if((m=t.match(new RegExp('(perder|baixar|tirar|lose|drop|shed|reduzir)\\s+(uns\\s+|cerca\\s+de\\s+|about\\s+|around\\s+)?'+kg))))r.target=+(profile.weight-mpNum(m[3])).toFixed(1),scores.lose=(scores.lose||0)+2;
  else if((m=t.match(new RegExp('(ganhar|aumentar|gain|put\\s+on|add)\\s+(uns\\s+|cerca\\s+de\\s+|about\\s+|around\\s+)?'+kg))))r.target=+(profile.weight+mpNum(m[3])).toFixed(1),scores.gain=(scores.gain||0)+2;
  else if((m=t.match(new RegExp('(chegar\\s+(aos|ao|a)|ficar\\s+com|pesar|para\\s+os|reach|get\\s+to|weigh|down\\s+to|up\\s+to|target)\\s+(os\\s+)?'+kg)))){const v=mpNum(m[4]);r.target=v;if(v<profile.weight-0.5)scores.lose=(scores.lose||0)+2;else if(v>profile.weight+0.5)scores.gain=(scores.gain||0)+2;}
  else if((m=t.match(/(\d+(?:[.,]\d+)?)\s*(lbs?|pounds)/))){const lb=mpNum(m[1])*0.4536;if(/lose|drop|perder/.test(t))r.target=+(profile.weight-lb).toFixed(1);else if(/gain|ganhar/.test(t))r.target=+(profile.weight+lb).toFixed(1);}
  if(r.target!==null&&(r.target<30||r.target>250))r.target=null;
  if((m=t.match(/(\d+)\s*(semanas|weeks)/)))r.weeks=+m[1];else if((m=t.match(/(\d+)\s*(meses|months)/)))r.weeks=+m[1]*4.3;
  /* objetivo principal */
  const order=['lose','gain','strength','endurance','tone','health'];
  r.goals=order.filter(k=>scores[k]).sort((a,b)=>scores[b]-scores[a]||order.indexOf(a)-order.indexOf(b));
  r.goal=r.goals[0]||null;
  if(!r.goal){r.detected=false;r.goal='health';}
  /* dias e duração */
  const dayRe=/\b(\d|um|uma|duas|dois|tres|quatro|cinco|seis|two|three|four|five|six)\s*(x|vezes|dias|days|times|treinos|sessoes|sessions)\b\s*(por|a|na|per|each|every)?\s*(semana|week)?/g;
  for(const dm of t.matchAll(dayRe)){
    /* "em 14 dias" / "in 10 days" é um prazo, não a frequência de treino */
    if(/^(dias|days)$/.test(dm[2])&&!dm[4]&&/\b(em|in|within|durante|for|daqui\s+a)\s*$/.test(t.slice(0,dm.index)))continue;
    const n=/\d/.test(dm[1])?+dm[1]:MP_WORDNUM[dm[1]];if(n){r.days=Math.min(6,Math.max(2,n));break;}
  }
  if(!r.days&&/todos\s+os\s+dias|every\s*day|daily|diariamente/.test(t))r.days=6;
  if((m=t.match(/(\d{2,3})\s*(min|minutos|minutes|mins)\b/)))r.minutes=+m[1];
  else if(/meia\s+hora|half\s+(an\s+)?hour/.test(t))r.minutes=30;
  else if(/(uma|1)\s*(hora|h\b)|an\s+hour|1\s*hour/.test(t))r.minutes=60;
  else if(/hora\s+e\s+meia|1h30|hour\s+and\s+a\s+half/.test(t))r.minutes=75;
  if(r.minutes)r.minutes=Math.min(90,Math.max(20,r.minutes));
  /* local e equipamento */
  const home=/\bem\s+casa\b|\bcasa\b|\bhome\b|apartamento|apartment|sala\s+de\s+estar|living\s+room|garagem|garage/.test(t),gym=/ginasio|\bgym\b|ginasios/.test(t);
  r.place=home&&gym?'hybrid':home?'home':'gym';
  const eq=[['d',/halter|dumbbell/],['k',/kettlebell/],['b',/elastic|banda|bands?\b|resistance\s+band/],['p',/barra\s+(de\s+)?(elevac|fixa|pull)|pull.?up\s+bar|chin.?up\s+bar|barra\s+na\s+porta/],['bench',/banco|bench/],['rope',/corda|jump\s*rope|skipping/],['bike',/bicicleta\s+(estatica|em\s+casa)|exercise\s+bike|stationary\s+bike/]];
  for(const [k,re] of eq)if(re.test(t))r.equipment.push(k);
  /* nível */
  if(/iniciante|principiante|comecar|comecando|nunca\s+treinei|sem\s+experiencia|beginner|first\s+time|never\s+(trained|worked)|just\s+start|newbie|novato|pouca\s+experiencia/.test(t))r.level='beginner';
  else if(/avancad|experiente|competi|advanced|experienced|\d+\s*(anos|years)\s+(de\s+treino|a\s+treinar|training|lifting)/.test(t))r.level='advanced';
  else if(/intermedi|intermediate|algum(a)?\s+experiencia|some\s+experience/.test(t))r.level='intermediate';
  /* lesões (antes do foco para não confundir "costas") */
  for(const [k,re] of Object.entries(MP_INJ))if(re.test(t))r.injuries.push(k);
  for(const [k,re] of Object.entries(MP_FOCUS))if(re.test(t)&&!(k==='back'&&r.injuries.includes('back'))&&!(k==='shoulders'&&r.injuries.includes('shoulder')))r.focus.push(k);
  if(/corpo\s+(todo|inteiro)|full\s*body|whole\s+body/.test(t))r.focus=['full'];
  /* alimentação */
  if(/vegan[oa]?\b|vegan\b|plant.based|100%\s*vegetal/.test(t))r.diet.push('vegan');
  else if(/vegetarian[oa]?|vegetarian|nao\s+como\s+carne|don'?t\s+eat\s+meat|no\s+meat|sem\s+carne/.test(t))r.diet.push('vegetarian');
  else if(/pescetarian|pescatarian|pescetarian/.test(t))r.diet.push('pescatarian');
  if(/lactose|sem\s+leite|dairy.free|no\s+dairy|sem\s+(lacticinios|laticinios)/.test(t))r.diet.push('lactose');
  if(/gluten|celiac|doenca\s+celiaca/.test(t))r.diet.push('gluten');
  for(const [k,re] of Object.entries(MP_ALLERGY))if(re.test(t))r.allergies.push(k);
  if(/alerg\w*\s+(a|ao|aos|as)?\s*(frutos\s+secos)|nut\s+allerg/.test(t)&&!r.allergies.includes('nuts'))r.allergies.push('nuts');
  if(r.allergies.includes('dairy')&&!r.diet.includes('lactose'))r.diet.push('lactose');
  const dislikeRe=/(nao\s+gosto\s+(de|do|da|dos|das)|detesto|odeio|nao\s+como|nao\s+suporto|don'?t\s+(like|eat)|do\s+not\s+(like|eat)|hate|can'?t\s+stand|dislike)\s+([^.;,!?]+)/g;
  for(const mm of t.matchAll(dislikeRe)){
    const chunk=mm[mm.length-1];if(/^\s*(treinar|correr|cardio|train|running|run|exercis|acordar|wake)/.test(chunk))continue;
    for(const [re,key] of MP_DISLIKE_MAP)if(re.test(chunk)&&!r.dislikes.includes(key))r.dislikes.push(key);
  }
  if(r.dislikes.includes('meat')&&!r.diet.length)r.diet.push('nomeat');
  if((m=t.match(/(\d)\s*(refeicoes|refeicao|meals?)/)))r.meals=Math.min(6,Math.max(3,+m[1]));
  return r;
}

/* ---------- Cálculos ---------- */
function mpMetrics(p,goal,days,level,vegan){
  const bmi=p.weight/((p.height/100)**2);
  const bmr=10*p.weight+6.25*p.height-5*p.age+(p.sex==='m'?5:-161);
  const factor={2:1.375,3:1.45,4:1.55,5:1.65,6:1.725}[days]||1.45;
  const tdee=bmr*factor;
  /* Para ganhar massa, quanto mais experiente, menor o excedente (evita ganhar gordura). */
  const gain={beginner:0.12,intermediate:0.1,advanced:0.07}[level]||0.1;
  const adj={lose:-0.2,gain,strength:0.05,endurance:0,tone:-0.1,health:0}[goal];
  let kcal=tdee*(1+adj);
  const floor=p.sex==='m'?1500:1200;
  if(goal==='lose'||goal==='tone')kcal=Math.max(kcal,floor,bmr*1.05);
  if(p.age<18)kcal=Math.max(kcal,tdee);
  kcal=Math.round(kcal/10)*10;
  /* Proteína entre 1,4 e 2 g por kg. Com IMC acima de 30 conta-se um peso de referência, para não pedir gramas irreais. */
  const refWeight=bmi>30?27*(p.height/100)**2:p.weight;
  /* Numa alimentação vegan, 1,6 g/kg é uma meta alcançável com comida normal. */
  let pkg={lose:2,gain:1.8,strength:1.8,tone:1.8,endurance:1.6,health:1.4}[goal];
  if(vegan)pkg=Math.min(pkg,1.6);
  const protein=Math.round(refWeight*pkg),fat=Math.round(Math.max(kcal*(goal==='endurance'?0.25:0.28)/9,refWeight*0.6)),carbs=Math.max(50,Math.round((kcal-protein*4-fat*9)/4));
  const water=Math.round((p.weight*35+days*70)/100)/10;
  const fibre=Math.max(25,Math.round(kcal*0.014));
  /* Ritmo esperado em kg por semana (7700 kcal ≈ 1 kg). */
  const rate=Math.round((kcal-tdee)*7/7700*100)/100;
  return {bmi,bmr:Math.round(bmr),tdee:Math.round(tdee),kcal,protein,fat,carbs,water,fibre,rate};
}
function mpBmiLabel(b){return b<18.5?mpL('Abaixo do peso','Underweight'):b<25?mpL('Peso normal','Healthy weight'):b<30?mpL('Excesso de peso','Overweight'):mpL('Obesidade','Obesity');}

/* ---------- Base de exercícios ----------
   w: onde/material ('g' ginásio, 'h' só peso corporal, 'd' halteres, 'k' kettlebell, 'b' elásticos, 'p' barra de elevações, 'bench' banco)
   x: lesões a evitar */
const MP_EX={
  squat:[['Agachamento goblet','Goblet squat',['g','d','k'],['knee']],['Agachamento com barra','Barbell back squat',['g'],['knee','back']],['Leg press','Leg press',['g'],['knee']],['Hack squat na máquina','Hack squat',['g'],['knee']],['Agachamento com peso corporal','Bodyweight squat',['h'],['knee']],['Agachamento lento (3 s a descer)','Tempo squat (3 s down)',['h'],['knee']],['Agachamento a uma perna para uma cadeira','Single-leg box squat',['h'],['knee','ankle']],['Ponte de glúteos','Glute bridge',['g','h'],[]]],
  hinge:[['Peso morto romeno','Romanian deadlift',['g'],['back']],['Peso morto convencional','Conventional deadlift',['g'],['back']],['Peso morto romeno com halteres','Dumbbell Romanian deadlift',['d'],['back']],['Kettlebell swing','Kettlebell swing',['k'],['back']],['Leg curl na máquina','Machine leg curl',['g'],[]],['Ponte de glúteos unilateral','Single-leg glute bridge',['h'],[]],['Curl de isquiotibiais com toalha','Towel hamstring slide',['h'],[]]],
  lunge:[['Afundos à retaguarda','Reverse lunges',['g','d','h'],['knee']],['Agachamento búlgaro','Bulgarian split squat',['g','d','h'],['knee']],['Step-up no banco','Bench step-ups',['g','bench'],['knee']],['Abdução de anca com elástico','Banded hip abduction',['g','b'],[]],['Elevação lateral da perna, deitado','Side-lying leg raise',['h'],[]]],
  glute:[['Hip thrust com barra','Barbell hip thrust',['g'],[]],['Hip thrust com halter','Dumbbell hip thrust',['d'],[]],['Ponte de glúteos com pausa','Paused glute bridge',['h'],[]]],
  pushH:[['Supino com halteres','Dumbbell bench press',['g','d'],['shoulder']],['Supino com barra','Barbell bench press',['g'],['shoulder','wrist']],['Chest press na máquina','Machine chest press',['g'],[]],['Flexões','Push-ups',['h'],['wrist','shoulder']],['Flexões inclinadas','Incline push-ups',['h'],['wrist']],['Press de peito com elástico','Banded chest press',['b'],[]],['Prancha com toque no ombro','Plank shoulder taps',['h'],['wrist','shoulder']],['Isometria de peito (palmas juntas)','Chest squeeze isometric',['h'],[]]],
  pushH2:[['Supino inclinado com halteres','Incline dumbbell press',['g','d'],['shoulder']],['Aberturas na polia','Cable fly',['g'],['shoulder']],['Peck deck','Pec deck',['g'],['shoulder']],['Flexões com pés elevados','Decline push-ups',['h'],['shoulder','wrist']],['Flexões com pausa em baixo','Pause push-ups',['h'],['shoulder','wrist']],['Isometria de peito (palmas juntas)','Chest squeeze isometric',['h'],[]]],
  pushV:[['Press de ombros com halteres','Dumbbell shoulder press',['g','d'],['shoulder']],['Press militar com barra','Barbell overhead press',['g'],['shoulder','back']],['Press de ombros com elástico','Banded shoulder press',['b'],['shoulder']],['Pike push-ups','Pike push-ups',['h'],['shoulder','wrist']],['Face pull','Face pull',['g','b'],[]],['Elevações em Y deitado','Prone Y-raises',['h'],[]]],
  lateral:[['Elevações laterais com halteres','Dumbbell lateral raises',['g','d'],['shoulder']],['Elevações laterais na polia','Cable lateral raises',['g'],['shoulder']],['Elevações laterais com elástico','Banded lateral raises',['b'],['shoulder']],['Elevações em Y deitado','Prone Y-raises',['h'],[]]],
  pullV:[['Puxada na polia','Lat pulldown',['g'],[]],['Puxada com pega neutra','Neutral-grip pulldown',['g'],[]],['Elevações','Pull-ups',['p'],['shoulder']],['Puxada com elástico','Banded lat pulldown',['b'],[]],['Remada invertida debaixo de uma mesa','Table inverted row',['h'],[]],['Puxada em W deitado','Prone W pulls',['h'],[]]],
  pullH:[['Remada sentada na polia','Seated cable row',['g'],[]],['Remada com barra','Barbell row',['g'],['back']],['Remada com halter','One-arm dumbbell row',['g','d'],[]],['Remada com kettlebell','Kettlebell row',['k'],['back']],['Remada com elástico','Banded row',['b'],[]],['Remada com toalha na porta','Door towel row',['h'],[]]],
  rear:[['Face pull','Face pull',['g','b'],[]],['Aberturas invertidas com halteres','Dumbbell reverse fly',['d'],[]],['Elevações em T deitado','Prone T-raises',['h'],[]]],
  biceps:[['Curl com halteres','Dumbbell curl',['g','d'],[]],['Curl martelo','Hammer curl',['g','d'],[]],['Curl com elástico','Banded curl',['b'],[]],['Curl com toalha (isométrico)','Towel isometric curl',['h'],[]]],
  triceps:[['Tríceps na polia','Cable triceps pushdown',['g'],[]],['Extensão de tríceps com halter','Dumbbell triceps extension',['d'],['shoulder']],['Extensão de tríceps com elástico','Banded triceps extension',['b'],[]],['Fundos numa cadeira','Chair dips',['h'],['shoulder','wrist']],['Flexões fechadas inclinadas','Close-grip incline push-ups',['h'],['wrist']],['Extensão de tríceps no chão (isométrico)','Floor triceps isometric',['h'],[]]],
  calves:[['Gémeos na máquina','Machine calf raises',['g'],['ankle']],['Elevação de gémeos','Standing calf raises',['h'],['ankle']],['Gémeos sentado','Seated calf raises',['g','h'],[]]],
  core:[['Prancha','Plank',['g','h'],['wrist']],['Dead bug','Dead bug',['g','h'],[]],['Bird dog','Bird dog',['g','h'],[]],['Pallof press','Pallof press',['g','b'],[]],['Prancha lateral','Side plank',['g','h'],['shoulder']],['Abdominais bicicleta','Bicycle crunches',['g','h'],['back']],['Mountain climbers','Mountain climbers',['h'],['wrist','shoulder']],['Elevação de pernas suspenso','Hanging leg raise',['g','p'],['back','shoulder']]]
};
/* Exercícios que exigem técnica já treinada: um iniciante só os recebe se não houver alternativa. */
const MP_HARD=new Set(['Agachamento com barra','Peso morto convencional','Press militar com barra','Remada com barra','Agachamento a uma perna para uma cadeira','Elevação de pernas suspenso','Flexões com pés elevados','Elevações']);
/* Como executar cada exercício. */
const MP_CUE={
  'Agachamento goblet':['Peso junto ao peito; senta entre os calcanhares com as costas direitas.','Hold the weight at your chest; sit between your heels with a tall back.'],
  'Agachamento com barra':['Barra nas costas, pés à largura dos ombros; joelhos acompanham as pontas dos pés.','Bar on your upper back, feet shoulder-width; knees track over toes.'],
  'Leg press':['Desce até 90° sem descolar a lombar do banco; não bloqueies os joelhos.','Lower to 90° keeping your lower back on the pad; do not lock your knees.'],
  'Hack squat na máquina':['Costas apoiadas; desce devagar e empurra com o pé inteiro.','Back against the pad; lower slowly and drive through the whole foot.'],
  'Agachamento com peso corporal':['Anca para trás e para baixo, peito aberto, calcanhares no chão.','Hips back and down, chest up, heels on the floor.'],
  'Agachamento lento (3 s a descer)':['Conta 3 segundos a descer e sobe com energia.','Count 3 seconds down, then drive up.'],
  'Agachamento a uma perna para uma cadeira':['Numa perna, toca a cadeira com controlo e levanta-te.','On one leg, touch the chair under control and stand up.'],
  'Ponte de glúteos':['Aperta os glúteos no topo sem arquear a lombar.','Squeeze your glutes at the top without arching your back.'],
  'Peso morto romeno':['Anca para trás, barra junto às pernas, costas neutras.','Push hips back, bar close to your legs, neutral spine.'],
  'Peso morto convencional':['Aperta o abdominal, empurra o chão e mantém a barra junto às canelas.','Brace, push the floor away and keep the bar against your shins.'],
  'Peso morto romeno com halteres':['Desce até sentir os isquiotibiais, sem curvar as costas.','Lower until your hamstrings stretch, without rounding your back.'],
  'Kettlebell swing':['O movimento vem da anca, não dos braços.','Power comes from the hips, not the arms.'],
  'Leg curl na máquina':['Dobra os joelhos sem levantar a anca; desce devagar.','Curl without lifting your hips; lower slowly.'],
  'Ponte de glúteos unilateral':['Um pé no chão, anca nivelada.','One foot down, hips level.'],
  'Curl de isquiotibiais com toalha':['Deitado, calcanhares numa toalha em chão liso; puxa-os para ti.','Lying down, heels on a towel on a smooth floor; drag them towards you.'],
  'Afundos à retaguarda':['Passo atrás e joelho de trás quase no chão.','Step back until the rear knee nearly touches the floor.'],
  'Agachamento búlgaro':['Pé de trás num apoio; tronco ligeiramente inclinado.','Rear foot raised; lean your torso slightly forward.'],
  'Step-up no banco':['Sobe com a perna de cima, sem impulso da de baixo.','Drive with the top leg, no push from the bottom one.'],
  'Abdução de anca com elástico':['Afasta os joelhos contra o elástico e volta devagar.','Push your knees out against the band and return slowly.'],
  'Elevação lateral da perna, deitado':['Pé ligeiramente para baixo, sem rodar a anca.','Toes slightly down, do not roll your hips.'],
  'Hip thrust com barra':['Omoplatas no banco; sobe até o tronco ficar alinhado.','Shoulder blades on the bench; lift until your torso is level.'],
  'Hip thrust com halter':['Queixo para o peito e glúteos apertados no topo.','Tuck your chin and squeeze at the top.'],
  'Ponte de glúteos com pausa':['Segura 2 segundos no topo.','Hold for 2 seconds at the top.'],
  'Supino com halteres':['Omoplatas juntas; cotovelos a cerca de 45° do tronco.','Shoulder blades together; elbows about 45° from your body.'],
  'Supino com barra':['Pés firmes, barra ao nível do peito; treina com alguém por perto.','Feet planted, bar to your chest; have a spotter nearby.'],
  'Chest press na máquina':['Pegas à altura do peito; não encolhas os ombros.','Handles at chest height; keep shoulders down.'],
  'Flexões':['Corpo em linha reta, peito quase no chão.','Body in a straight line, chest close to the floor.'],
  'Flexões inclinadas':['Mãos numa mesa ou sofá; quanto mais baixo o apoio, mais difícil.','Hands on a table or sofa; the lower the support, the harder.'],
  'Press de peito com elástico':['Elástico atrás das costas; estende os braços à frente.','Band behind your back; press straight ahead.'],
  'Prancha com toque no ombro':['Pés afastados para a anca não rodar.','Feet wide so your hips stay still.'],
  'Isometria de peito (palmas juntas)':['Empurra uma palma contra a outra com força.','Press your palms together hard.'],
  'Supino inclinado com halteres':['Banco a 30°; desce com controlo.','Bench at 30°; lower under control.'],
  'Aberturas na polia':['Braços quase esticados, como a abraçar.','Arms slightly bent, as if hugging.'],
  'Peck deck':['Junta os braços sem bater nas placas ao voltar.','Bring the arms together and return without slamming.'],
  'Flexões com pés elevados':['Pés numa cadeira firme, abdominal apertado.','Feet on a sturdy chair, brace your core.'],
  'Flexões com pausa em baixo':['Pára 2 segundos em baixo sem relaxar.','Pause 2 seconds at the bottom without relaxing.'],
  'Press de ombros com halteres':['Sobe sem arquear a lombar.','Press up without arching your back.'],
  'Press militar com barra':['Glúteos e abdominal apertados; barra sobe junto à cara.','Squeeze glutes and core; bar travels close to your face.'],
  'Press de ombros com elástico':['Pisa o elástico e empurra para cima.','Stand on the band and press up.'],
  'Pike push-ups':['Anca alta em V; leva a testa em direção ao chão.','Hips high in a V; lower your forehead towards the floor.'],
  'Face pull':['Puxa à altura da cara com os cotovelos altos.','Pull towards your face with elbows high.'],
  'Elevações em Y deitado':['Deitado de barriga para baixo, braços em Y, polegares para cima.','Face down, arms in a Y, thumbs up.'],
  'Elevações laterais com halteres':['Sobe até à altura dos ombros, sem balançar.','Raise to shoulder height without swinging.'],
  'Elevações laterais na polia':['Movimento lento, cotovelo ligeiramente dobrado.','Move slowly, elbow slightly bent.'],
  'Elevações laterais com elástico':['Controla a descida.','Control the way down.'],
  'Puxada na polia':['Leva os cotovelos para baixo, em direção às costelas.','Drive your elbows down towards your ribs.'],
  'Puxada com pega neutra':['Peito para a barra, sem balançar o tronco.','Chest to the bar, do not swing.'],
  'Elevações':['Começa pendurado e sobe até o queixo passar a barra.','Start from a hang and pull until your chin clears the bar.'],
  'Puxada com elástico':['Elástico preso em cima; puxa os cotovelos para baixo.','Anchor the band high; pull your elbows down.'],
  'Remada invertida debaixo de uma mesa':['Só numa mesa pesada e estável; puxa o peito para o tampo.','Only under a heavy, stable table; pull your chest to it.'],
  'Puxada em W deitado':['De barriga para baixo, junta as omoplatas formando um W.','Face down, squeeze your shoulder blades into a W.'],
  'Remada sentada na polia':['Junta as omoplatas no fim de cada repetição.','Squeeze your shoulder blades at the end of each rep.'],
  'Remada com barra':['Tronco inclinado, costas neutras, barra até ao umbigo.','Hinge forward, neutral back, bar to your navel.'],
  'Remada com halter':['Uma mão apoiada; puxa o cotovelo para a anca.','One hand supported; pull your elbow to your hip.'],
  'Remada com kettlebell':['Costas direitas e sem rodar o tronco.','Flat back, no twisting.'],
  'Remada com elástico':['Puxa até às costelas e volta devagar.','Pull to your ribs and return slowly.'],
  'Remada com toalha na porta':['Toalha bem presa numa porta fechada; inclina-te e puxa.','Towel firmly anchored in a closed door; lean back and pull.'],
  'Aberturas invertidas com halteres':['Peso leve; abre os braços com o tronco inclinado.','Light weight; open your arms while hinged.'],
  'Elevações em T deitado':['Braços em T, sobe pouco mas com controlo.','Arms in a T, small lifts with control.'],
  'Curl com halteres':['Cotovelos junto ao corpo.','Keep your elbows by your sides.'],
  'Curl martelo':['Polegares para cima durante todo o movimento.','Thumbs up throughout.'],
  'Curl com elástico':['Não deixes o corpo balançar.','Do not swing your body.'],
  'Curl com toalha (isométrico)':['Puxa a toalha presa no pé durante o tempo indicado.','Pull a towel anchored under your foot for the set time.'],
  'Tríceps na polia':['Só o antebraço se mexe.','Only your forearms move.'],
  'Extensão de tríceps com halter':['Cotovelos a apontar para cima.','Elbows pointing up.'],
  'Extensão de tríceps com elástico':['Estende totalmente e volta devagar.','Fully extend and return slowly.'],
  'Fundos numa cadeira':['Cadeira encostada à parede; desce até 90°.','Chair against a wall; dip to 90°.'],
  'Flexões fechadas inclinadas':['Mãos juntas num apoio alto.','Hands close together on a raised surface.'],
  'Extensão de tríceps no chão (isométrico)':['Apoiado nos antebraços, empurra o chão como a esticar os braços.','On your forearms, push as if straightening your arms.'],
  'Gémeos na máquina':['Pausa em cima e alonga em baixo.','Pause at the top, stretch at the bottom.'],
  'Elevação de gémeos':['Num degrau ganhas mais amplitude.','A step gives you more range.'],
  'Gémeos sentado':['Movimento completo, sem pressa.','Full range, no rush.'],
  'Prancha':['Anca alinhada; respira sem prender o ar.','Hips level; keep breathing.'],
  'Dead bug':['Lombar colada ao chão enquanto estendes braço e perna opostos.','Keep your lower back down as you extend opposite arm and leg.'],
  'Bird dog':['De gatas, estende braço e perna opostos sem rodar.','On all fours, extend opposite arm and leg without rotating.'],
  'Pallof press':['Resiste à rotação enquanto empurras à frente.','Resist the twist as you press out.'],
  'Prancha lateral':['Corpo em linha, anca alta.','Body in a line, hips high.'],
  'Abdominais bicicleta':['Devagar, ombro em direção ao joelho oposto.','Slowly, shoulder towards the opposite knee.'],
  'Mountain climbers':['Joelhos ao peito alternadamente, anca baixa.','Drive knees to chest alternately, hips low.'],
  'Elevação de pernas suspenso':['Sem balanço; sobe os joelhos ou as pernas.','No swinging; raise knees or legs.']
};
/* Grupo muscular de cada padrão, para contar as séries por semana. */
const MP_MUSCLE={squat:'legs',hinge:'legs',lunge:'legs',glute:'legs',calves:'legs',pushH:'chest',pushH2:'chest',pushV:'shoulders',lateral:'shoulders',rear:'shoulders',pullV:'back',pullH:'back',biceps:'arms',triceps:'arms',core:'core'};
const MP_DAYS={
  fbA:{pt:'Corpo inteiro A',en:'Full body A',p:['squat','pushH','pullV','hinge','lateral','core','biceps']},
  fbB:{pt:'Corpo inteiro B',en:'Full body B',p:['hinge','pushV','pullH','lunge','pushH2','core','triceps']},
  fbC:{pt:'Corpo inteiro C',en:'Full body C',p:['lunge','pushH','pullH','glute','rear','core','calves']},
  upper:{pt:'Tronco superior',en:'Upper body',p:['pushH','pullH','pushV','pullV','lateral','biceps','triceps']},
  lower:{pt:'Tronco inferior',en:'Lower body',p:['squat','hinge','lunge','glute','calves','core','core']},
  push:{pt:'Empurrar · peito, ombros e tríceps',en:'Push · chest, shoulders & triceps',p:['pushH','pushV','pushH2','lateral','triceps','core','triceps']},
  pull:{pt:'Puxar · costas e bíceps',en:'Pull · back & biceps',p:['pullV','pullH','rear','pullH','biceps','core','biceps']},
  legs:{pt:'Pernas e glúteos',en:'Legs & glutes',p:['squat','hinge','lunge','glute','calves','core','core']}
};
const MP_FOCUS_PATTERN={legs:'lunge',glutes:'glute',arms:'biceps',abs:'core',back:'pullH',chest:'pushH2',shoulders:'lateral'};
const MP_WEEK={2:[0,3],3:[0,2,4],4:[0,1,3,4],5:[0,1,2,4,5],6:[0,1,2,3,4,5]};

function mpAvailable(place,equipment){
  if(place==='gym')return new Set(['g','d','k','p','bench']);
  return new Set(['h',...equipment]);
}
function mpPick(pattern,avail,injuries,variant=0,used=new Set(),level='intermediate'){
  let list=MP_EX[pattern].filter(x=>x[2].some(w=>avail.has(w))&&!x[3].some(i=>injuries.includes(i)));
  if(level==='beginner'){const easy=list.filter(x=>!MP_HARD.has(x[0]));if(easy.length)list=easy;}
  const pool=list.filter(x=>!used.has(x[0]));
  const src=pool.length?pool:list;
  if(!src.length)return null;
  return src[Math.min(variant,src.length-1)];
}
function mpScheme(goal,level,accessory){
  const s={strength:[4,'4–6','2–3 min'],gain:[4,'8–12','90 s'],lose:[3,'12–15','45 s'],tone:[3,'12–15','60 s'],endurance:[3,'15–20','30–45 s'],health:[3,'10–12','60 s']}[goal].slice();
  if(accessory){s[0]=Math.min(s[0],3);if(goal==='strength')s[1]='8–10',s[2]='90 s';}
  if(level==='beginner')s[0]=Math.max(2,s[0]-1);
  if(level==='advanced'&&!accessory)s[0]+=1;
  return s;
}
function mpCardio(kind,injuries,place,equipment){
  const lowImpact=injuries.includes('knee')||injuries.includes('ankle')||injuries.includes('back');
  const machine=place==='home'?(equipment.includes('bike')?mpL('bicicleta estática','stationary bike'):lowImpact?mpL('marcha rápida no lugar ou caminhada','brisk walking'):equipment.includes('rope')?mpL('corda de saltar','jump rope'):mpL('corrida ou caminhada rápida','running or brisk walking')):(lowImpact?mpL('bicicleta ou elíptica','bike or elliptical'):mpL('passadeira, bicicleta ou remo','treadmill, bike or rower'));
  const run=lowImpact?mpL('bicicleta/elíptica','bike/elliptical'):mpL('corrida','running');
  return {
    hiit:[mpL(`Finalizador HIIT (${machine})`,`HIIT finisher (${machine})`),'8×','20 s / 40 s'],
    liss:{pt:'Cardio contínuo e mobilidade',en:'Steady cardio & mobility',items:[[mpL('Aquecimento progressivo','Progressive warm-up'),'1×','8 min'],[mpL(`Cardio moderado (${machine}) — consegues falar, mas não cantar`,`Moderate cardio (${machine}) — you can talk but not sing`),'1×','30–40 min'],[mpL('Mobilidade: anca, coluna torácica e ombros','Mobility: hips, thoracic spine and shoulders'),'1×','10 min']]},
    intervals:{pt:'Intervalos',en:'Intervals',items:[[mpL('Aquecimento leve','Easy warm-up'),'1×','10 min'],[mpL(`Intervalos de ${run}: 2 min forte / 2 min leve`,`${run} intervals: 2 min hard / 2 min easy`),'6–8×','4 min'],[mpL('Retorno à calma e alongamentos','Cool-down and stretching'),'1×','8 min']]},
    tempo:{pt:'Ritmo sustentado',en:'Tempo session',items:[[mpL('Aquecimento leve','Easy warm-up'),'1×','10 min'],[mpL(`${run} a ritmo confortavelmente difícil`,`${run} at a comfortably hard pace`),'1×','20–25 min'],[mpL('Retorno à calma','Cool-down'),'1×','5–10 min']]},
    long:{pt:'Sessão longa e fácil',en:'Long easy session',items:[[mpL(`${run} a ritmo fácil e conversável`,`Easy conversational ${run}`),'1×','45–70 min'],[mpL('Alongamentos e mobilidade','Stretching and mobility'),'1×','10 min']]},
    easy:{pt:'Recuperação ativa',en:'Active recovery',items:[[mpL('Cardio muito leve','Very easy cardio'),'1×','25–30 min'],[mpL('Mobilidade e respiração','Mobility and breathing'),'1×','15 min']]}
  };
}
function mpSplit(goal,days,level){
  const beginner=level==='beginner';
  if(goal==='endurance')return {2:['intervals','fbA'],3:['intervals','fbA','long'],4:['intervals','fbA','tempo','long'],5:['intervals','fbA','tempo','fbB','long'],6:['intervals','fbA','tempo','fbB','easy','long']}[days];
  if(goal==='gain'||goal==='strength')return {2:['fbA','fbB'],3:beginner?['fbA','fbB','fbC']:['push','pull','legs'],4:['upper','lower','upper','lower'],5:['push','pull','legs','upper','lower'],6:['push','pull','legs','push','pull','legs']}[days];
  if(goal==='lose')return {2:['fbA','fbB'],3:['fbA','fbB','fbC'],4:['upper','lower','liss','fbC'],5:['upper','lower','liss','upper','lower'],6:['upper','lower','liss','upper','lower','liss']}[days];
  return {2:['fbA','fbB'],3:['fbA','fbB','fbC'],4:['upper','lower','upper','lower'],5:['upper','lower','liss','upper','lower'],6:['upper','lower','liss','upper','lower','liss']}[days];
}
function mpWarmup(key){
  if(['upper','push','pull'].includes(key))return mpL('5 min de cardio leve, rotações de ombros, 10 flexões na parede e 1–2 séries leves do 1.º exercício.','5 min easy cardio, shoulder circles, 10 wall push-ups and 1–2 light sets of exercise 1.');
  if(['lower','legs'].includes(key))return mpL('5 min de bicicleta ou marcha, 10 agachamentos sem carga, 10 pontes de glúteos e 1–2 séries leves do 1.º exercício.','5 min bike or march, 10 unloaded squats, 10 glute bridges and 1–2 light sets of exercise 1.');
  return mpL('5 min de cardio leve, mobilidade de anca e ombros e 1–2 séries leves do 1.º exercício.','5 min easy cardio, hip and shoulder mobility and 1–2 light sets of exercise 1.');
}
function mpVolume(training){
  const total={legs:0,chest:0,back:0,shoulders:0,arms:0,core:0};
  for(const day of training)for(const x of day.items)if(x.muscle)total[x.muscle]+=x.setCount;
  const names={legs:['Pernas e glúteos','Legs & glutes'],chest:['Peito','Chest'],back:['Costas','Back'],shoulders:['Ombros','Shoulders'],arms:['Braços','Arms'],core:['Abdominais','Core']};
  return Object.entries(total).filter(([,v])=>v).map(([k,v])=>({name:SG.L(...names[k]),sets:v}));
}
function mpProgression(goal){
  if(goal==='endurance')return [
    [mpL('Semanas 1–2','Weeks 1–2'),mpL('Ritmo fácil em quase tudo: consegues conversar. Aprende os exercícios de força.','Keep almost everything easy: you can hold a conversation. Learn the strength moves.')],
    [mpL('Semanas 3–4','Weeks 3–4'),mpL('Aumenta o tempo da sessão longa em cerca de 10% por semana.','Add about 10% to your long session each week.')],
    [mpL('Semanas 5–6','Weeks 5–6'),mpL('Acrescenta 1–2 repetições aos intervalos e 5 min ao ritmo sustentado.','Add 1–2 interval reps and 5 min of tempo work.')],
    [mpL('Semana 7','Week 7'),mpL('A semana mais exigente. Dorme bem e come hidratos antes das sessões longas.','The hardest week. Sleep well and eat carbs before long sessions.')],
    [mpL('Semana 8','Week 8'),mpL('Semana leve: metade do volume. No fim, faz um teste (por exemplo, 5 km) e compara.','Easy week: half the volume. Finish with a test (for example 5 km) and compare.')]];
  return [
    [mpL('Semanas 1–2','Weeks 1–2'),mpL('Aprende os movimentos. Termina cada série quando ainda conseguirias fazer 2–3 repetições.','Learn the movements. End each set with 2–3 reps still in the tank.')],
    [mpL('Semanas 3–4','Weeks 3–4'),mpL('Sobe as repetições até ao topo do intervalo; depois aumenta um pouco a carga (ou escolhe uma variação mais difícil).','Build reps to the top of the range, then add a little load (or pick a harder variation).')],
    [mpL('Semanas 5–6','Weeks 5–6'),mpL('Junta 1 série aos 2 primeiros exercícios e fica a 1–2 repetições do limite.','Add 1 set to the first 2 exercises and stop 1–2 reps short of failure.')],
    [mpL('Semana 7','Week 7'),mpL('A semana mais exigente: aproxima-te do limite, sempre com boa técnica.','The hardest week: get close to your limit, always with good form.')],
    [mpL('Semana 8','Week 8'),mpL('Semana leve: metade das séries. Depois recomeça o ciclo com mais carga.','Deload: half the sets. Then start the cycle again with more load.')]];
}
function mpActivity(goal){
  const cardio={lose:['3 caminhadas rápidas de 30–40 min nos dias sem treino e 8 000–10 000 passos por dia.','3 brisk 30–40 min walks on non-training days and 8,000–10,000 steps a day.'],
    gain:['2 sessões leves de 20–30 min e cerca de 7 000 passos por dia, sem exagerar para não gastar o excedente.','2 easy 20–30 min sessions and about 7,000 steps a day, without burning off your surplus.'],
    strength:['2 sessões leves de 20–30 min e cerca de 7 000 passos por dia.','2 easy 20–30 min sessions and about 7,000 steps a day.'],
    endurance:['As sessões do plano já contam. Nos dias de descanso, caminha ou faz mobilidade.','Your planned sessions already count. On rest days, walk or do mobility.'],
    tone:['2–3 caminhadas rápidas de 30 min e 8 000 passos por dia.','2–3 brisk 30 min walks and 8,000 steps a day.'],
    health:['Soma 150–300 min de atividade moderada por semana e 7 000–8 000 passos por dia.','Build up to 150–300 min of moderate activity a week and 7,000–8,000 steps a day.']}[goal];
  return SG.L(...cardio);
}
function mpTraining(r,p){
  const days=r.days,minutes=r.minutes,level=r.level;
  const count=minutes<=25?4:minutes<=35?5:minutes<=50?6:7;
  const split=mpSplit(r.goal,days,level);
  const cardio=mpCardio(null,r.injuries,r.place,r.equipment);
  const weekNames=[0,1,2,3,4,5,6].map(i=>new Date(2024,0,1+i).toLocaleDateString(SG.locale(),{weekday:'long'}));
  const slots=MP_WEEK[days];
  const seen={};
  return split.map((key,i)=>{
    const place=r.place==='hybrid'?(i%2?'home':'gym'):r.place;
    const where=place==='home'?mpL('Casa','Home'):mpL('Ginásio','Gym');
    if(cardio[key]&&cardio[key].items)return {day:cap(weekNames[slots[i]]),weekday:slots[i],title:SG.L(cardio[key].pt,cardio[key].en),where,cardio:true,items:cardio[key].items.map(([n,s,rest])=>({name:n,sets:s,reps:rest,rest:''}))};
    const tpl=MP_DAYS[key],avail=mpAvailable(place,r.equipment),variant=seen[key]=(seen[key]??-1)+1;
    let patterns=tpl.p.slice(0,count);
    const lowerP=['lunge','glute'],upperP=['biceps','pushH2','pullH','lateral'];
    const pushP=['triceps','pushH2','lateral'],pullP=['biceps','pullH'];
    const fits=fp=>fp==='core'||(['lower','legs'].includes(key)?lowerP.includes(fp):key==='push'?pushP.includes(fp):key==='pull'?pullP.includes(fp):key==='upper'?upperP.includes(fp):true);
    const focus=[...new Set(r.focus.filter(f=>f!=='full').map(f=>f==='arms'&&key==='push'?'triceps':MP_FOCUS_PATTERN[f]).filter(fp=>fp&&fits(fp)))];
    focus.forEach((fp,n)=>{if(!patterns.includes(fp))patterns.splice(Math.min(patterns.length,2+n),0,fp);});
    while(patterns.length>count+1){const idx=patterns.map((x,i)=>i).reverse().find(i=>!focus.includes(patterns[i]));if(idx===undefined)break;patterns.splice(idx,1);}
    const used=new Set(),items=[];
    patterns.forEach((pt,idx)=>{const ex=mpPick(pt,avail,r.injuries,variant,used,level);if(!ex)return;used.add(ex[0]);const [sets,reps,rest]=mpScheme(r.goal,level,idx>=3);items.push({name:SG.L(ex[0],ex[1]),key:ex[0],cue:MP_CUE[ex[0]]?SG.L(...MP_CUE[ex[0]]):'',muscle:MP_MUSCLE[pt],setCount:sets,sets:sets+'×',reps,rest,focus:focus.includes(pt)});});
    if(r.goal==='lose'||r.goal==='tone'){const h=cardio.hiit;items.push({name:h[0],sets:h[1],reps:h[2],rest:'',finisher:true});}
    if(r.goal==='health')items.push({name:mpL('Mobilidade e alongamentos','Mobility and stretching'),sets:'1×',reps:'5–10 min',rest:'',finisher:true});
    return {day:cap(weekNames[slots[i]]),weekday:slots[i],title:SG.L(tpl.pt,tpl.en),where,warmup:mpWarmup(key),items};
  });
}

/* Ajustes ao plano (dias, duração, nível, foco) feitos pelo assistente por cima do que o cliente escreveu. */
const MP_LEVELS=['beginner','intermediate','advanced'];
function mpApplyTweaks(r,t){
  if(!t)return r;
  if(t.days)r.days=Math.min(6,Math.max(2,Math.round(t.days)));
  if(t.minutes)r.minutes=Math.min(90,Math.max(20,Math.round(t.minutes)));
  if(MP_LEVELS.includes(t.level))r.level=t.level;
  if(Array.isArray(t.focus)&&t.focus.length){
    const valid=t.focus.filter(f=>MP_LABEL.focus[f]);
    r.focus=valid.includes('full')?['full']:[...new Set([...valid,...r.focus.filter(f=>f!=='full')])];
  }
  return r;
}
/* O plano do cliente guardado (com o local e os ajustes). */
/* Treinos por semana que o cliente disse que faz (2 a 6). Mais tarde pode mudar; o plano ajusta-se. */
const MP_DAYS_OPTIONS=[2,3,4,5,6];
const mpDays=saved=>MP_DAYS_OPTIONS.includes(saved&&saved.days)?saved.days:null;
function mpPlan(saved,page){
  /* A escolha do cliente vale mais do que o que escreveu no objetivo; os ajustes do assistente valem mais do que a escolha. */
  const tweaks={...(mpDays(saved)?{days:saved.days}:{}),...(saved.tweaks||{})};
  return mpBuild(saved.profile,saved.goalText,saved.override,mpWhere(saved),page===undefined?(saved.foodPage||0):page,Object.keys(tweaks).length?tweaks:null);
}
function mpBuild(profile,goalText,override,where,page=0,tweaks=null){
  const parsed=mpParse(goalText,profile);
  const r={...parsed};
  if(where&&where.place){r.place=where.place;r.equipment=[...new Set([...(where.equipment||[]).filter(x=>x!=='none'&&x!=='mat'),...(where.place==='gym'?[]:r.equipment)])];if(where.place==='gym')r.equipment=[];}
  if(override)r.goal=override;
  const warnings=[];
  const bmi=profile.weight/((profile.height/100)**2);
  if(!r.days)r.days=r.goal==='gain'||r.goal==='strength'?4:3;
  if(!r.minutes)r.minutes=r.level==='advanced'?60:45;
  if(!r.level)r.level='beginner';
  mpApplyTweaks(r,tweaks);
  if(r.goal==='lose'&&bmi<18.5){r.goal='health';warnings.push(mpL('O teu IMC já está abaixo do recomendado, por isso não criámos um défice calórico. O plano foca-se em saúde e força.','Your BMI is already below the recommended range, so no calorie deficit was applied. The plan focuses on health and strength.'));}
  if(profile.age<18)warnings.push(mpL('Tens menos de 18 anos: treina com acompanhamento de um adulto ou treinador e evita dietas restritivas.','You are under 18: train with a coach or adult supervising and avoid restrictive diets.'));
  if(r.injuries.length)warnings.push(mpL('Retirámos exercícios que costumam agravar as zonas que referiste. Se houver dor, para e fala com um fisioterapeuta.','We removed exercises that commonly aggravate the areas you mentioned. If anything hurts, stop and see a physiotherapist.'));
  const met=mpMetrics(profile,r.goal,r.days,r.level,r.diet.includes('vegan'));
  let eta=null;
  if(r.target){
    const diff=r.target-profile.weight;
    /* Só há data prevista quando as calorias do plano levam o peso no sentido do alvo. */
    if(Math.abs(diff)>=0.5&&Math.abs(met.rate)>=0.05&&Math.sign(diff)===Math.sign(met.rate))eta=Math.ceil(diff/met.rate);
    if(eta&&r.weeks&&eta>r.weeks*1.15)warnings.push(mpL(`Chegar a ${mpFmt(r.target)} kg em ${Math.round(r.weeks)} semanas não é realista de forma saudável. Ao ritmo deste plano são cerca de ${eta} semanas.`,`Reaching ${mpFmt(r.target)} kg in ${Math.round(r.weeks)} weeks is not realistic in a healthy way. At this plan's pace it takes about ${eta} weeks.`));
    if(diff<0&&r.target/((profile.height/100)**2)<18.5)warnings.push(mpL('O peso-alvo indicado fica abaixo de um IMC saudável. Recomendamos falar com um profissional de saúde.','Your target weight falls below a healthy BMI. We recommend talking to a health professional.'));
  }
  const training=mpTraining(r,profile);
  return {r,met,eta,warnings,training,volume:mpVolume(training),progression:mpProgression(r.goal),activity:mpActivity(r.goal),nutrition:mpNutrition(r,met,page)};
}

/* ---------- Etiquetas ---------- */
const MP_LABEL={
  goal:{lose:['Perder peso','Lose weight'],gain:['Ganhar massa muscular','Build muscle'],strength:['Ganhar força','Get stronger'],endurance:['Melhorar a resistência','Improve endurance'],tone:['Tonificar','Tone up'],health:['Saúde e bem-estar','Health & wellbeing']},
  level:{beginner:['Iniciante','Beginner'],intermediate:['Intermédio','Intermediate'],advanced:['Avançado','Advanced']},
  place:{gym:['Ginásio','Gym'],home:['Casa','Home'],hybrid:['Ginásio + casa','Gym + home']},
  equipment:{d:['halteres','dumbbells'],k:['kettlebell','kettlebell'],b:['elásticos','bands'],p:['barra de elevações','pull-up bar'],bench:['banco','bench'],rope:['corda','jump rope'],bike:['bicicleta','bike']},
  focus:{legs:['pernas','legs'],glutes:['glúteos','glutes'],arms:['braços','arms'],abs:['abdominais','abs'],back:['costas','back'],chest:['peito','chest'],shoulders:['ombros','shoulders'],full:['corpo inteiro','full body']},
  injury:{knee:['joelho','knee'],back:['costas','back'],shoulder:['ombro','shoulder'],wrist:['pulso','wrist'],ankle:['tornozelo','ankle']},
  diet:{vegan:['Vegano','Vegan'],vegetarian:['Vegetariano','Vegetarian'],pescatarian:['Pescetariano','Pescatarian'],lactose:['Sem lactose','Lactose-free'],gluten:['Sem glúten','Gluten-free'],nomeat:['Sem carne','No meat']},
  allergy:{nuts:['frutos secos','tree nuts'],peanut:['amendoim','peanuts'],shellfish:['marisco','shellfish'],fish:['peixe','fish'],egg:['ovo','egg'],soy:['soja','soy'],dairy:['leite','milk']},
  dislike:{fish:['peixe','fish'],meat:['carne','meat'],chicken:['frango','chicken'],egg:['ovos','eggs'],tuna:['atum','tuna'],salmon:['salmão','salmon'],tofu:['tofu','tofu'],milk:['leite','milk'],yogurt:['iogurte','yoghurt'],cheese:['queijo','cheese'],oats:['aveia','oats'],banana:['banana','banana'],broccoli:['brócolos','broccoli'],rice:['arroz','rice'],pasta:['massa','pasta'],sweetpotato:['batata-doce','sweet potato'],potato:['batata','potato'],lentils:['lentilhas','lentils'],chickpeas:['grão','chickpeas'],avocado:['abacate','avocado'],turkey:['peru','turkey'],beef:['vaca','beef'],quinoa:['quinoa','quinoa'],shellfish:['marisco','shellfish'],hake:['pescada','hake'],peanut:['manteiga de amendoim','peanut butter'],whey:['batidos de proteína','protein shakes'],mushroom:['cogumelos','mushrooms'],cod:['bacalhau','cod'],pork:['porco','pork'],beans:['feijão','beans'],bread:['pão','bread']}
};
const mpLab=(group,key)=>{const v=MP_LABEL[group][key];return v?SG.L(v[0],v[1]):key;};
function mpChips(r,profile,showDefaults=true){
  const c=[];const chip=(label,value,tone='')=>c.push(`<span class="mp-chip ${tone}"><small>${label}</small>${value}</span>`);
  chip(mpL('Objetivo','Goal'),mpLab('goal',r.goal)+(r.detected===false?' *':''),'pink');
  if(r.goals&&r.goals.length>1)chip(mpL('Também','Also'),r.goals.slice(1).map(g=>mpLab('goal',g)).join(', '));
  if(r.target)chip(mpL('Peso-alvo','Target weight'),mpFmt(r.target)+' kg');
  if(r.weeks)chip(mpL('Prazo','Timeframe'),Math.round(r.weeks)+' '+mpL('semanas','weeks'));
  if(r.days||showDefaults)chip(mpL('Treinos','Workouts'),(r.days||'—')+' '+mpL('por semana','per week'));
  if(r.minutes)chip(mpL('Duração','Duration'),r.minutes+' min');
  chip(mpL('Local','Where'),mpLab('place',r.place)+(r.place!=='gym'?' · '+(r.equipment.length?r.equipment.map(e=>mpLab('equipment',e)).join(', '):mpL('peso corporal','bodyweight')):''));
  if(r.level)chip(mpL('Nível','Level'),mpLab('level',r.level));
  if(r.focus.length)chip(mpL('Foco','Focus'),r.focus.map(f=>mpLab('focus',f)).join(', '));
  if(r.injuries.length)chip(mpL('Cuidado com','Careful with'),r.injuries.map(i=>mpLab('injury',i)).join(', '),'warn');
  if(r.diet.length)chip(mpL('Alimentação','Diet'),r.diet.map(d=>mpLab('diet',d)).join(', '),'green');
  if(r.allergies.length)chip(mpL('Alergias','Allergies'),r.allergies.map(a=>mpLab('allergy',a)).join(', '),'warn');
  if(r.dislikes.length)chip(mpL('Não gostas de','You dislike'),r.dislikes.map(d=>mpLab('dislike',d)).join(', '));
  if(r.meals)chip(mpL('Refeições','Meals'),r.meals+' '+mpL('por dia','per day'));
  return c.join('');
}

/* ---------- Ecrãs ---------- */
function mpAppOnly(){const u=state?.user;if(!u||u.role==='admin')return false;const p=(state.plans||[]).find(x=>x.id===u.plan);return !!(p&&p.appOnly)||u.plan==='app';}
function mpWhere(saved){const w=saved.where;if(!w)return w;return mpAppOnly()?{...w,place:'home'}:w;}
function mpPlanNote(){return mpAppOnly()?`<div class="mp-plan-note">${icon('crown')}<div><b>${mpL('Plano Mensal','Monthly plan')}</b> — ${mpL('inclui o plano alimentar e o plano de treino em casa. Para teres treinos no ginásio, muda para o Essential, Premium ou Elite.','includes the meal plan and the home training plan. To get gym workouts, switch to Essential, Premium or Elite.')}<br><button class="link-btn" data-route="account">${mpL('Ver planos','See plans')}${icon('arrow')}</button></div></div>`:'';}
const MP_EQUIP=[['none','Nenhum (só peso corporal)','None (bodyweight only)'],['d','Halteres','Dumbbells'],['k','Kettlebell','Kettlebell'],['b','Elásticos','Resistance bands'],['p','Barra de elevações','Pull-up bar'],['bench','Banco','Bench'],['mat','Tapete','Mat'],['rope','Corda de saltar','Jump rope'],['bike','Bicicleta estática','Exercise bike']];
function mpWhereLabel(w){if(!w)return '';const eq=(w.equipment||[]).filter(x=>x!=='none'&&x!=='mat');return mpLab('place',w.place)+(w.place!=='gym'?' · '+(eq.length?eq.map(e=>mpLab('equipment',e)).join(', '):mpL('peso corporal','bodyweight')):'');}
const MP_EXAMPLES=[
  ['Quero perder 6 kg em 3 meses, treinar 3 vezes por semana no ginásio, 45 minutos. Sou iniciante.','I want to lose 6 kg in 3 months, train 3 times a week at the gym for 45 minutes. I am a beginner.'],
  ['Ganhar massa muscular nos braços e peito, 4 dias por semana, 60 min. Sou vegetariano.','Build muscle in my arms and chest, 4 days a week, 60 min. I am vegetarian.'],
  ['Tonificar pernas e glúteos em casa com halteres e elásticos, 30 minutos, sem lactose.','Tone my legs and glutes at home with dumbbells and bands, 30 minutes, lactose-free.'],
  ['Melhorar a resistência para correr 10 km. Tenho dores no joelho e não gosto de peixe.','Improve my endurance to run 10 km. I have knee pain and I don\'t like fish.']
];
function mpProgress(step){const steps=[mpL('Os teus dados','Your details'),mpL('Onde treinas','Where you train'),mpL('O teu objetivo','Your goal'),mpL('O teu plano','Your plan')];return `<div class="mp-steps" aria-label="${mpL('Progresso','Progress')}">${steps.map((s,i)=>`<div class="mp-step ${i<step?'done':''} ${i===step?'active':''}"><span>${i<step?icon('check'):i+1}</span>${s}</div>`).join('<i></i>')}</div><div class="mp-bar"><span style="width:${(step+1)/4*100}%"></span></div>`;}
function mpHeading(){return heading('My Plan<span class="pink">.</span>',mpL('Treino e alimentação à tua medida, criados a partir dos teus dados e do teu objetivo.','Training and nutrition built around your details and your goal.'),'',mpL('PLANO PERSONALIZADO','PERSONALISED PLAN'));}
function myPlanPage(){
  const saved=mpLoad();
  let step=MP.step||(saved.plan&&saved.where?'result':!saved.profile?'data':!saved.where?'place':'goal');
  if(step!=='data'&&!saved.profile)step='data';
  if((step==='goal'||step==='result')&&!saved.where)step='place';
  if(step==='result'&&!saved.goalText)step='goal';
  MP.step=step;
  const p=saved.profile||{};
  if(step==='data')return `<div data-no-translate>${mpHeading()}${mpProgress(0)}<section class="panel mp-card"><div class="mp-card-head"><span class="mp-num">01</span><div><h2>${mpL('Vamos conhecer-te','Let\'s get to know you')}</h2><p class="panel-subtitle">${mpL('Usamos estes dados para calcular as tuas calorias, macronutrientes e a carga de treino.','We use these details to calculate your calories, macros and training load.')}</p></div></div><form data-form="myplan.data"><div class="form-grid mp-grid">
    ${field(mpL('Altura (cm)','Height (cm)'),'height',p.height||'','number','required min="120" max="230" step="1" inputmode="numeric" placeholder="175"')}
    ${field(mpL('Peso (kg)','Weight (kg)'),'weight',p.weight||'','number','required min="30" max="300" step="0.1" inputmode="decimal" placeholder="72"')}
    ${field(mpL('Idade','Age'),'age',p.age||'','number','required min="13" max="99" step="1" inputmode="numeric" placeholder="25"')}
    <fieldset class="field mp-sex"><legend>${mpL('Sexo (para o cálculo das calorias)','Sex (for the calorie calculation)')}</legend><label><input type="radio" name="sex" value="m" ${p.sex!=='f'?'checked':''}><span>${mpL('Masculino','Male')}</span></label><label><input type="radio" name="sex" value="f" ${p.sex==='f'?'checked':''}><span>${mpL('Feminino','Female')}</span></label></fieldset>
    </div><div class="form-actions"><button class="btn btn-primary" type="submit">${mpL('Continuar','Continue')}${icon('arrow')}</button></div></form></section></div>`;
  if(step==='place'){const appOnly=mpAppOnly();const w={...(saved.where||{place:appOnly?'home':'gym',equipment:[]})};if(appOnly)w.place='home';const opts=[['gym','dumbbell',mpL('Ginásio','Gym'),mpL('Máquinas, barras e halteres à disposição.','Machines, barbells and dumbbells available.')],['home','user',mpL('Casa','Home'),mpL('Treinos com o teu peso corporal ou o material que tens.','Bodyweight or the equipment you own.')],['hybrid','arrow',mpL('Ambos','Both'),mpL('Alterna dias no ginásio com dias em casa.','Alternate gym days with home days.')]];
    return `<div data-no-translate>${mpHeading()}${mpProgress(1)}<section class="panel mp-card"><div class="mp-card-head"><span class="mp-num">02</span><div><h2>${mpL('Onde vais treinar?','Where will you train?')}</h2><p class="panel-subtitle">${mpL('O plano de treino é montado com os exercícios que consegues fazer nesse local.','Your training plan is built with exercises you can do there.')}</p></div></div>
    ${mpPlanNote()}<form data-form="myplan.place" class="mp-place-form"><div class="mp-places">${opts.map(([v,ic,t,d])=>{const locked=appOnly&&v!=='home';return `<label class="mp-place ${locked?'locked':''}"><input type="radio" name="place" value="${v}" ${w.place===v?'checked':''} ${locked?'disabled':''}><span>${icon(ic)}<b>${t}</b><small>${locked?mpL('Não incluído no plano Mensal.','Not included in the Monthly plan.'):d}</small></span></label>`;}).join('')}</div>
    <fieldset class="mp-equip"><legend>${mpL('Que material tens em casa?','What equipment do you have at home?')}</legend><div class="mp-equip-grid">${MP_EQUIP.map(([v,pt,en])=>`<label><input type="checkbox" name="equip" value="${v}" ${(w.equipment||[]).includes(v)?'checked':''}><span>${SG.L(pt,en)}</span></label>`).join('')}</div><p class="small muted">${mpL('Se não tiveres nada, usamos apenas o peso corporal.','If you have nothing, we will use bodyweight only.')}</p></fieldset>
    <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="mp-edit-data">${mpL('Voltar','Back')}</button><button class="btn btn-primary" type="submit">${mpL('Continuar','Continue')}${icon('arrow')}</button></div></form></section></div>`;}
  if(step==='goal'){const bmi=p.weight/((p.height/100)**2);return `<div data-no-translate>${mpHeading()}${mpProgress(2)}<section class="panel mp-card"><div class="mp-card-head"><span class="mp-num">03</span><div><h2>${mpL('Qual é o teu objetivo?','What is your goal?')}</h2><p class="panel-subtitle">${mpL('Escreve à tua maneira. Podes referir quantos minutos queres treinar, o teu nível, zonas a focar, lesões, alimentação, alergias ou alimentos de que não gostas.','Write it your own way. You can mention how many minutes you want to train, your level, areas to focus on, injuries, diet, allergies or foods you dislike.')}</p></div></div>
    <div class="mp-profile-line"><span>${p.height} cm</span><span>${mpFmt(p.weight)} kg</span><span>${p.age} ${mpL('anos','years')}</span><span>${mpL('IMC','BMI')} ${mpFmt(bmi)}</span><span>${mpWhereLabel(mpWhere(saved))}</span><button class="link-btn" data-action="mp-edit-place">${mpL('Mudar local','Change place')}${icon('arrow')}</button><button class="link-btn" data-action="mp-edit-data">${mpL('Editar dados','Edit details')}${icon('arrow')}</button></div>
    <form data-form="myplan.goal"><fieldset class="field mp-sex mp-days"><legend>${mpL('Quantos treinos fazes por semana?','How many workouts do you do per week?')}</legend>${MP_DAYS_OPTIONS.map(n=>`<label><input type="radio" name="days" value="${n}" ${mpGoalDays(saved)===n?'checked':''} required><span>${n} ${mpL('treinos','workouts')}</span></label>`).join('')}</fieldset><p class="small muted mp-days-note">${mpL('O plano de treino é montado com este número de dias. Podes mudá-lo quando quiseres, no teu plano, e ele ajusta-se.','Your training plan is built with this many days. You can change it any time on your plan and it adjusts.')}</p><label class="field full">${mpL('O meu objetivo','My goal')}<textarea id="mp-goal" name="goal" required minlength="3" maxlength="1000" rows="4" placeholder="${e(SG.L(MP_EXAMPLES[0][0],MP_EXAMPLES[0][1]))}">${e(saved.goalText||'')}</textarea></label>
    <div class="mp-examples"><span class="small muted">${mpL('Experimenta um exemplo:','Try an example:')}</span>${MP_EXAMPLES.map((x,i)=>`<button type="button" class="mp-example" data-action="mp-example" data-id="${i}">${e(SG.L(x[0],x[1]))}</button>`).join('')}</div>
    <div class="mp-understood"><div class="eyebrow">${icon('bolt')} ${mpL('O que percebi','What I understood')}</div><div id="mp-preview" class="mp-chips">${mpPreview(saved.goalText||'',p,mpWhere(saved),mpGoalDays(saved))}</div></div>
    <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="mp-edit-place">${mpL('Voltar','Back')}</button><button class="btn btn-primary" type="submit">${mpL('Criar o meu plano','Create my plan')}${icon('arrow')}</button></div></form></section></div>`;}
  /* resultado */
  const plan=mpPlan(saved);MP.override=saved.override||null;
  const {r,met,eta,warnings,training,volume,progression,activity,nutrition}=plan;
  const pace=Math.abs(met.rate)>=0.05?` · ${met.rate>0?'+':'−'}${mpFmt(Math.abs(met.rate))} kg/${mpL('semana','week')}`:'';
  const bmi=met.bmi;
  /* Em planos com muitas calorias os pratos podem não chegar lá sozinhos: diz o que juntar. */
  const gap=Math.round((met.kcal-nutrition.reduce((a,m)=>a+(m.options.length?m.options.reduce((b,o)=>b+o.kcal,0)/m.options.length:0),0))/50)*50;
  return `<div data-no-translate>${mpHeading()}${mpProgress(3)}
  <section class="mp-hero"><div><span class="badge">${icon('bolt')} ${mpLab('goal',r.goal)}</span><h2>${mpL('O teu plano está pronto','Your plan is ready')}<span class="pink">.</span></h2><p class="mp-quote">“${e(saved.goalText)}”</p><div class="mp-chips">${mpChips(r,p)}</div>${mpTweakNote(saved)}${r.detected===false?`<p class="small muted" style="margin-top:12px">* ${mpL('Não identifiquei um objetivo claro, por isso assumi saúde e bem-estar. Podes ajustar ao lado.','I could not identify a clear goal, so I assumed health & wellbeing. You can adjust it here.')}</p>`:''}</div>
  <div class="mp-hero-side"><label class="field">${mpL('Treinos por semana','Workouts per week')}<select id="mp-days">${MP_DAYS_OPTIONS.map(n=>`<option value="${n}" ${n===r.days?'selected':''}>${n} ${mpL('treinos por semana','workouts per week')}</option>`).join('')}</select></label><label class="field">${mpL('Ajustar objetivo','Adjust goal')}<select id="mp-override">${Object.keys(MP_LABEL.goal).map(g=>`<option value="${g}" ${g===r.goal?'selected':''}>${mpLab('goal',g)}</option>`).join('')}</select></label><div class="mp-hero-actions">${button(mpL('Mudar objetivo','Change goal'),'mp-edit-goal','',false,'message')}${button(mpL('Mudar local de treino','Change where I train'),'mp-edit-place','',false,'pin')}${button(mpL('Editar dados','Edit details'),'mp-edit-data','',false,'user')}${button(mpL('Imprimir','Print'),'mp-print','',false,'download')}</div></div></section>
  ${mpPlanNote()}${warnings.map(w=>`<div class="notice-box">${icon('info')}<span>${w}</span></div>`).join('')}
  <div class="metric-grid">${metric(mpL('Calorias diárias','Daily calories'),`${met.kcal}<small> kcal</small>`,mpL(`Manutenção ≈ ${met.tdee} kcal`,`Maintenance ≈ ${met.tdee} kcal`)+pace,'flame',true)}${metric(mpL('Proteína','Protein'),`${met.protein}<small> g</small>`,`${mpL('Hidratos','Carbs')} ${met.carbs} g · ${mpL('Gordura','Fat')} ${met.fat} g`,'bolt')}${metric(mpL('IMC','BMI'),mpFmt(bmi),mpBmiLabel(bmi),'scale')}${metric(mpL('Água','Water'),`${mpFmt(met.water)}<small> L</small>`,eta?mpL(`Meta em ≈ ${eta} semanas`,`Target in ≈ ${eta} weeks`):mpL('Por dia, mais nos dias de treino','Per day, more on training days'),'heart')}</div>
  <div class="mp-macros" role="img" aria-label="${mpL('Distribuição de macronutrientes','Macronutrient split')}">${[['p',met.protein*4,mpL('Proteína','Protein')],['c',met.carbs*4,mpL('Hidratos','Carbs')],['f',met.fat*9,mpL('Gordura','Fat')]].map(([k,v,l])=>`<span class="mp-m-${k}" style="flex:${v}"><b>${l}</b> ${Math.round(v/met.kcal*100)}%</span>`).join('')}</div>
  <div class="section-header"><h2>${icon('dumbbell')} ${mpL('Plano de treino semanal','Weekly training plan')}</h2><span class="badge neutral">${r.days} ${mpL('dias','days')} · ${r.minutes} min · ${mpLab('level',r.level)}</span></div>
  <div class="mp-week">${training.map((d,i)=>`<article class="panel mp-day ${d.cardio?'cardio':''}"><div class="mp-day-top"><span class="mp-day-name">${d.day}</span><span class="badge ${d.cardio?'success':'neutral'}">${d.where}</span></div><h3>${String.fromCharCode(65+i)} · ${d.title}</h3>${d.warmup?`<p class="mp-warm"><b>${mpL('Aquecimento','Warm-up')}:</b> ${d.warmup}</p>`:''}<ol>${d.items.map(x=>`<li class="${x.finisher?'finisher':''} ${x.focus?'focus':''}"><span>${e(x.name)}${x.focus?` <em>${mpL('foco','focus')}</em>`:''}</span><small>${x.sets} ${x.reps?'· '+x.reps:''}${x.rest?' · '+mpL('descanso','rest')+' '+x.rest:''}</small>${x.cue?`<i class="mp-cue">${e(x.cue)}</i>`:''}</li>`).join('')}</ol></article>`).join('')}</div>
  <section class="panel vertical-space">${panelTitle(mpL('As tuas próximas 8 semanas','Your next 8 weeks'),mpL('O mesmo plano, cada vez um pouco mais exigente.','The same plan, a little more demanding each time.'))}<ol class="mp-weeks">${progression.map(([w,t])=>`<li><b>${w}</b><span>${t}</span></li>`).join('')}</ol></section>
  <section class="panel vertical-space mp-tips">${panelTitle(mpL('Para teres resultados','To get results'))}<div class="three-cols"><div><h3 class="pink">${mpL('Séries por semana','Sets per week')}</h3><ul class="mp-volume">${volume.map(v=>`<li><span>${v.name}</span><b>${v.sets}</b></li>`).join('')}</ul><p class="small muted">${mpL('Para ganhar músculo, o objetivo é chegar às 10 ou mais séries por grupo.','To build muscle, work up to 10 or more sets per muscle group.')}</p></div><div><h3 class="pink">${mpL('Cardio e passos','Cardio and steps')}</h3><p class="small muted">${activity}</p></div><div><h3 class="pink">${mpL('Recuperação','Recovery')}</h3><p class="small muted">${mpL('Dorme 7–9 horas e deixa um dia entre treinos do mesmo grupo muscular. Dor aguda ou nas articulações é sinal para parar.','Sleep 7–9 hours and leave a day between sessions for the same muscle group. Sharp or joint pain means stop.')}</p></div></div></section>
  <div class="section-header"><h2>${icon('flame')} ${mpL('Plano alimentar','Meal plan')}</h2><span class="badge neutral">${met.kcal} kcal · ${nutrition.length} ${mpL('refeições','meals')}</span></div>
  <div class="mp-food-bar"><p class="small muted">${mpL(`Em cada refeição escolhe <b>uma</b> das 3 opções. Ao longo do dia procura ${met.fibre} g de fibra (fruta, legumes, integrais), menos de 5 g de sal e poucos açúcares adicionados.`,`At each meal pick <b>one</b> of the 3 options. Across the day aim for ${met.fibre} g of fibre (fruit, vegetables, wholegrains), under 5 g of salt and little added sugar.`)}</p>${button(mpL('Ver outras opções','Show other options'),'mp-more-food','',false,'spark')}</div>
  ${gap>=met.kcal*0.08?`<div class="notice-box">${icon('info')}<span>${mpL(`Estes pratos ficam cerca de ${gap} kcal abaixo da tua meta. Completa ao longo do dia com fruta, pão, azeite ou sementes.`,`These dishes fall about ${gap} kcal short of your target. Top up during the day with fruit, bread, olive oil or seeds.`)}</span></div>`:''}
  <div class="mp-meals">${nutrition.map(m=>`<article class="panel mp-meal"><div class="mp-meal-top"><div><span class="mp-time">${m.time}</span><h3>${m.label}</h3></div><span class="chip">≈ ${m.kcal} kcal · ${m.protein} g ${mpL('proteína','protein')}</span></div><div class="mp-options">${m.options.map((o,i)=>`<div class="mp-option"><span class="mp-opt-label">${mpL('Opção','Option')} ${String.fromCharCode(65+i)}</span><h4>${e(o.title)}</h4><p class="mp-macro-line">${o.kcal} kcal · P ${o.protein} g · ${mpL('H','C')} ${o.carbs} g · ${mpL('G','F')} ${o.fat} g</p><ul>${o.items.map(it=>`<li><span>${e(it.name)}</span><b>${e(it.amount)}</b></li>`).join('')}</ul><p class="mp-how">${e(o.how)}</p></div>`).join('')||`<p class="small muted">${mpL('Sem opções compatíveis — fala com um nutricionista.','No compatible options — please talk to a nutritionist.')}</p>`}</div></article>`).join('')}</div>
  <div class="notice-box vertical-space">${icon('shield')}<span>${mpL('Plano orientativo, calculado a partir de recomendações da OMS, da International Society of Sports Nutrition e do American College of Sports Medicine. Os valores dos alimentos são aproximados. Não substitui um médico, nutricionista ou treinador, sobretudo se tiveres alguma condição de saúde ou alergia grave.','General guidance based on recommendations from the WHO, the International Society of Sports Nutrition and the American College of Sports Medicine. Food values are approximate. It does not replace a doctor, dietitian or trainer, especially if you have a health condition or a serious allergy.')}</span></div></div>`;
}
/* Os treinos por semana a mostrar no passo do objetivo: a escolha guardada ou, num plano antigo, o que o plano já tem. */
function mpGoalDays(saved){if(mpDays(saved))return saved.days;try{if(saved.profile&&saved.goalText&&saved.where)return mpPlan(saved,0).r.days;}catch(_){/* sem plano */}return null;}
function mpPreview(text,profile,where,days){
  if(!String(text).trim())return `<span class="small muted">${mpL('Começa a escrever e vou mostrando aqui o que entendi.','Start typing and I will show what I understood here.')}</span>`;
  const r=mpParse(text,profile);
  if(MP_DAYS_OPTIONS.includes(days))r.days=days;
  if(where&&where.place){r.place=where.place;r.equipment=where.place==='gym'?[]:[...new Set([...(where.equipment||[]).filter(x=>x!=='none'&&x!=='mat'),...r.equipment])];}
  return mpChips(r,profile,false)+(r.detected===false?`<span class="small muted">${mpL('Ainda não percebi o objetivo principal (ex.: perder peso, ganhar massa, força, resistência, tonificar, saúde).','I have not spotted the main goal yet (e.g. lose weight, build muscle, strength, endurance, tone, health).')}</span>`:'');
}
function mpHandleAction(action,el){
  const saved=mpLoad();
  switch(action){
    case 'mp-example':{const t=$('#mp-goal');const x=MP_EXAMPLES[Number(el.dataset.id)];t.value=SG.L(x[0],x[1]);t.dispatchEvent(new Event('input',{bubbles:true}));t.focus();return true;}
    case 'mp-edit-data':MP.step='data';render();return true;
    case 'mp-edit-goal':MP.step='goal';render();return true;
    case 'mp-edit-place':MP.step='place';render();return true;
    case 'mp-print':window.print();return true;
    case 'mp-reset-tweaks':mpSave({...saved,tweaks:null});render();toast(mpL('Plano original reposto.','Original plan restored.'));return true;
    case 'mp-more-food':mpSave({...saved,foodPage:(saved.foodPage||0)+1});render();return true;
  }
  return false;
}
function mpHandleSubmit(action,p,form){
  const saved=mpLoad();
  if(action==='myplan.place'){
    const place=mpAppOnly()?'home':['gym','home','hybrid'].includes(p.place)?p.place:'gym';
    const equipment=place==='gym'?[]:new FormData(form).getAll('equip').filter(x=>MP_EQUIP.some(e=>e[0]===x));
    mpSave({...saved,where:{place,equipment},plan:saved.plan&&!!saved.goalText});MP.step=saved.goalText&&saved.plan?'result':'goal';render();window.scrollTo({top:0,behavior:'instant'});
    if(MP.step==='result')toast(mpL('Plano atualizado para o novo local de treino.','Plan updated for your new training place.'));return true;
  }
  if(action==='myplan.data'){
    const profile={height:mpNum(p.height),weight:mpNum(p.weight),age:mpNum(p.age),sex:p.sex==='f'?'f':'m'};
    if(!(profile.height>=120&&profile.height<=230&&profile.weight>=30&&profile.weight<=300&&profile.age>=13&&profile.age<=99))throw new Error(mpL('Confirma a altura, o peso e a idade.','Please check your height, weight and age.'));
    mpSave({...saved,profile,plan:false});MP.step=saved.where?'goal':'place';render();window.scrollTo({top:0,behavior:'instant'});return true;
  }
  if(action==='myplan.goal'){
    const goalText=String(p.goal||'').trim();
    const days=Number(p.days);
    if(!MP_DAYS_OPTIONS.includes(days))throw new Error(mpL('Escolhe quantos treinos fazes por semana.','Choose how many workouts you do per week.'));
    if(goalText.length<3)throw new Error(mpL('Descreve o teu objetivo.','Describe your goal.'));
    mpSave({...saved,goalText,days,override:null,foodPage:0,tweaks:null,plan:true,createdAt:new Date().toISOString()});MP.step='result';render();window.scrollTo({top:0,behavior:'instant'});toast(mpL('O teu plano está pronto!','Your plan is ready!'));return true;
  }
  return false;
}
/* Aviso de que o assistente ajustou o plano, com a opção de voltar ao original. */
function mpTweakNote(saved){
  const t=saved.tweaks;if(!t||!(t.days||t.minutes||t.level||(t.focus&&t.focus.length)))return '';
  const parts=[];
  if(t.days)parts.push(t.days+' '+mpL('treinos por semana','workouts per week'));
  if(t.minutes)parts.push(t.minutes+' min');
  if(t.level)parts.push(mpL('nível ','level ')+mpLab('level',t.level).toLowerCase());
  if(t.focus&&t.focus.length)parts.push(mpL('foco em ','focus on ')+t.focus.map(f=>mpLab('focus',f)).join(', '));
  return `<div class="mp-tweaks">${icon('spark')}<span><b>${mpL('Ajustado pelo assistente','Adjusted by the assistant')}:</b> ${parts.join(' · ')}</span><button type="button" class="btn btn-ghost" data-action="mp-reset-tweaks">${mpL('Repor o plano original','Restore the original plan')}</button></div>`;
}
/* O cliente muda quantos treinos faz por semana: o plano de treino, as calorias e as refeições ajustam-se logo. */
function mpSetDays(value){
  const n=Number(value),saved=mpLoad();
  if(!MP_DAYS_OPTIONS.includes(n)){render();return;}
  const tweaks={...(saved.tweaks||{})};delete tweaks.days;
  mpSave({...saved,days:n,tweaks:Object.keys(tweaks).length?tweaks:null});
  render();toast(mpL(`Plano ajustado para ${n} treinos por semana.`,`Plan adjusted to ${n} workouts per week.`));
}
function mpOverride(value){const saved=mpLoad();mpSave({...saved,override:value});render();}
