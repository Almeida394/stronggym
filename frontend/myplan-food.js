/* Strongym — My Plan: alimentação.
   Pratos conhecidos e de que quase toda a gente gosta, com quantidades ajustadas às calorias e à proteína de cada
   refeição. Cada refeição tem pelo menos 3 opções, respeitando a dieta, as alergias e os alimentos recusados.
   Valores nutricionais aproximados por 100 g do alimento tal como é comido (cozinhado): [kcal, proteína, hidratos, gordura]. */
'use strict';

/* t: o que contém (para dietas e alergias) · d: palavras de "não gosto" · gf: nome sem glúten · lf: nome sem lactose
   u: alimento contado à unidade [gramas por unidade, singular, plural, singular EN, plural EN] */
const MP_FOODS={
  chicken:{pt:'Peito de frango',en:'Chicken breast',n:[165,31,0,3.6],t:['meat'],d:['chicken','meat']},
  turkey:{pt:'Peito de peru',en:'Turkey breast',n:[135,29,0,2],t:['meat'],d:['turkey','meat']},
  beefmince:{pt:'Carne picada de vaca magra',en:'Lean minced beef',n:[175,26,0,8],t:['meat'],d:['beef','meat']},
  steak:{pt:'Bife de vaca magro',en:'Lean beef steak',n:[180,28,0,7],t:['meat'],d:['beef','meat']},
  pork:{pt:'Febras de porco',en:'Pork loin steaks',n:[170,29,0,6],t:['meat','pork'],d:['pork','meat']},
  ham:{pt:'Fiambre de peru',en:'Turkey ham',n:[105,18,2,3],t:['meat'],d:['turkey','meat']},
  salmon:{pt:'Salmão',en:'Salmon',n:[208,20,0,13],t:['fish'],d:['salmon','fish']},
  hake:{pt:'Pescada',en:'Hake',n:[90,19,0,1.3],t:['fish'],d:['hake','fish']},
  cod:{pt:'Bacalhau demolhado desfiado',en:'Shredded salt cod (soaked)',n:[110,25,0,1],t:['fish'],d:['cod','fish']},
  tuna:{pt:'Atum ao natural',en:'Tuna in water',n:[116,26,0,1],t:['fish'],d:['tuna','fish']},
  shrimp:{pt:'Camarão',en:'Prawns',n:[99,23,0,0.8],t:['shellfish'],d:['shellfish']},
  egg:{pt:'Ovo',en:'Egg',n:[143,12.6,0.7,9.5],t:['egg'],d:['egg'],u:[55,'ovo','ovos','egg','eggs']},
  eggwhite:{pt:'Claras de ovo',en:'Egg whites',n:[52,11,0.7,0.2],t:['egg'],d:['egg']},
  tofu:{pt:'Tofu firme',en:'Firm tofu',n:[144,15,3,8.7],t:['soy'],d:['tofu']},
  soymince:{pt:'Proteína de soja hidratada',en:'Rehydrated soy mince',n:[105,18,7,0.5],t:['soy'],d:['tofu']},
  seitan:{pt:'Seitan',en:'Seitan',n:[120,24,5,1.5],t:['gluten'],d:[]},
  edamame:{pt:'Edamame (soja verde)',en:'Edamame beans',n:[121,12,9,5],t:['soy'],d:[]},
  peadrink:{pt:'Bebida de ervilha',en:'Pea drink',n:[44,3,1.5,2.5],t:[],d:[]},
  peaprotein:{pt:'Proteína de ervilha em pó',en:'Pea protein powder',n:[380,78,5,5],t:[],d:['whey']},
  whey:{pt:'Proteína whey em pó',en:'Whey protein powder',n:[390,78,7,6],t:['dairy'],d:['whey'],lf:['Whey isolada sem lactose','Lactose-free whey isolate']},
  milk:{pt:'Leite meio-gordo',en:'Semi-skimmed milk',n:[47,3.4,4.8,1.6],t:['dairy'],d:['milk'],lf:['Leite sem lactose','Lactose-free milk']},
  greek:{pt:'Iogurte grego magro (0%)',en:'Fat-free Greek yoghurt',n:[57,10,3.6,0.3],t:['dairy'],d:['yogurt'],lf:['Iogurte grego sem lactose','Lactose-free Greek yoghurt']},
  cottage:{pt:'Queijo fresco batido magro',en:'Low-fat quark',n:[70,12,4,0.3],t:['dairy'],d:['cheese'],lf:['Queijo fresco batido sem lactose','Lactose-free quark']},
  freshcheese:{pt:'Queijo fresco',en:'Fresh cheese',n:[140,11,4,9],t:['dairy'],d:['cheese'],lf:['Queijo fresco sem lactose','Lactose-free fresh cheese']},
  mozzarella:{pt:'Mozarela light',en:'Light mozzarella',n:[200,24,2,10],t:['dairy'],d:['cheese'],lf:['Mozarela sem lactose','Lactose-free mozzarella']},
  cheese:{pt:'Queijo flamengo magro',en:'Reduced-fat cheese',n:[260,28,0,16],t:['dairy'],d:['cheese'],lf:['Queijo sem lactose','Lactose-free cheese']},
  lentils:{pt:'Lentilhas cozidas',en:'Cooked lentils',n:[116,9,20,0.4],t:[],d:['lentils']},
  chickpeas:{pt:'Grão-de-bico cozido',en:'Cooked chickpeas',n:[164,9,27,2.6],t:[],d:['chickpeas']},
  beans:{pt:'Feijão cozido',en:'Cooked beans',n:[127,8.7,22,0.5],t:[],d:['beans']},
  hummus:{pt:'Húmus',en:'Hummus',n:[170,8,14,10],t:[],d:['chickpeas']},
  rice:{pt:'Arroz cozido',en:'Cooked rice',n:[130,2.7,28,0.3],t:[],d:['rice']},
  pasta:{pt:'Massa integral cozida',en:'Cooked wholewheat pasta',n:[140,5.3,28,0.9],t:['gluten'],d:['pasta'],gf:['Massa sem glúten cozida','Cooked gluten-free pasta']},
  potato:{pt:'Batata',en:'Potatoes',n:[87,1.9,20,0.1],t:[],d:['potato']},
  sweetpotato:{pt:'Batata-doce',en:'Sweet potato',n:[90,2,21,0.2],t:[],d:['sweetpotato']},
  quinoa:{pt:'Quinoa cozida',en:'Cooked quinoa',n:[120,4.4,21,1.9],t:[],d:['quinoa']},
  bread:{pt:'Pão integral',en:'Wholemeal bread',n:[250,10,43,3.5],t:['gluten'],d:['bread'],gf:['Pão sem glúten','Gluten-free bread'],u:[35,'fatia','fatias','slice','slices']},
  bun:{pt:'Pão de hambúrguer integral',en:'Wholemeal burger bun',n:[260,10,44,4],t:['gluten'],d:['bread'],gf:['Pão de hambúrguer sem glúten','Gluten-free burger bun'],u:[70,'pão','pães','bun','buns']},
  wrap:{pt:'Tortilha integral (wrap)',en:'Wholemeal tortilla wrap',n:[290,9,48,7],t:['gluten'],d:['bread'],gf:['Tortilha sem glúten','Gluten-free tortilla'],u:[62,'tortilha','tortilhas','wrap','wraps']},
  pita:{pt:'Pão pita integral (base)',en:'Wholemeal pitta (base)',n:[265,10,50,2],t:['gluten'],d:['bread'],gf:['Base de pizza sem glúten','Gluten-free pizza base'],u:[70,'base','bases','base','bases']},
  oats:{pt:'Flocos de aveia',en:'Rolled oats',n:[375,13,60,7],t:['gluten'],d:['oats'],gf:['Aveia certificada sem glúten','Certified gluten-free oats']},
  granola:{pt:'Granola',en:'Granola',n:[440,10,60,16],t:['gluten','nuts'],d:['oats']},
  ricecake:{pt:'Tostas de arroz',en:'Rice cakes',n:[385,8,81,3],t:[],d:['rice'],u:[9,'tosta','tostas','cake','cakes']},
  banana:{pt:'Banana',en:'Banana',n:[89,1.1,23,0.3],t:[],d:['banana'],u:[120,'banana','bananas','banana','bananas']},
  apple:{pt:'Maçã',en:'Apple',n:[52,0.3,14,0.2],t:[],d:[],u:[150,'maçã','maçãs','apple','apples']},
  orange:{pt:'Laranja',en:'Orange',n:[47,0.9,12,0.1],t:[],d:[],u:[160,'laranja','laranjas','orange','oranges']},
  kiwi:{pt:'Kiwi',en:'Kiwi',n:[61,1.1,15,0.5],t:[],d:[],u:[75,'kiwi','kiwis','kiwi','kiwis']},
  berries:{pt:'Morangos e frutos vermelhos',en:'Strawberries and berries',n:[45,0.9,10,0.3],t:[],d:[]},
  avocado:{pt:'Abacate',en:'Avocado',n:[160,2,9,15],t:[],d:['avocado']},
  peanutbutter:{pt:'Manteiga de amendoim',en:'Peanut butter',n:[600,25,20,50],t:['peanut'],d:['peanut']},
  almonds:{pt:'Amêndoas',en:'Almonds',n:[580,21,22,50],t:['nuts'],d:[]},
  seeds:{pt:'Sementes de abóbora',en:'Pumpkin seeds',n:[560,30,11,49],t:[],d:[]},
  chia:{pt:'Sementes de chia',en:'Chia seeds',n:[486,17,42,31],t:[],d:[]},
  honey:{pt:'Mel',en:'Honey',n:[304,0.3,82,0],t:['honey'],d:[]},
  darkchoc:{pt:'Chocolate negro (70–85%)',en:'Dark chocolate (70–85%)',n:[600,10,20,48],t:[],d:[]},
  cocoa:{pt:'Cacau em pó sem açúcar',en:'Unsweetened cocoa',n:[230,20,58,14],t:[],d:[]},
  cinnamon:{pt:'Canela',en:'Cinnamon',n:[0,0,0,0],t:[],d:[]},
  oliveoil:{pt:'Azeite',en:'Olive oil',n:[884,0,0,100],t:[],d:[]},
  salad:{pt:'Salada (alface, tomate, pepino)',en:'Salad (lettuce, tomato, cucumber)',n:[18,1,3.5,0.2],t:[],d:[]},
  tomato:{pt:'Tomate',en:'Tomato',n:[18,0.9,3.9,0.2],t:[],d:[]},
  tomatosauce:{pt:'Molho de tomate caseiro',en:'Home-made tomato sauce',n:[45,1.5,8,1],t:[],d:[]},
  vegmix:{pt:'Legumes (cebola, pimento, cenoura)',en:'Vegetables (onion, pepper, carrot)',n:[32,1,7,0.2],t:[],d:[]},
  broccoli:{pt:'Brócolos',en:'Broccoli',n:[35,2.4,7,0.4],t:[],d:['broccoli']},
  spinach:{pt:'Espinafres',en:'Spinach',n:[23,2.9,3.6,0.4],t:[],d:[]},
  mushroom:{pt:'Cogumelos',en:'Mushrooms',n:[22,3,3,0.3],t:[],d:['mushroom']},
  carrot:{pt:'Palitos de cenoura e pepino',en:'Carrot and cucumber sticks',n:[28,0.8,6,0.2],t:[],d:[]},
  curry:{pt:'Caril, alho e gengibre',en:'Curry, garlic and ginger',n:[0,0,0,0],t:[],d:[]},
  herbs:{pt:'Alho, ervas e limão',en:'Garlic, herbs and lemon',n:[0,0,0,0],t:[],d:[]}
};

/* Receitas. s: onde entra (b pequeno-almoço, m almoço/jantar, l lanche, c ceia) · g: objetivos onde é preferida
   i: [alimento, gramas de base, papel] — 'p' ajusta-se à proteína da refeição, 'c' às calorias, sem papel fica fixo. */
const MP_RECIPES=[
  /* pequenos-almoços */
  {s:'b',pt:'Panquecas de aveia e banana',en:'Oat and banana pancakes',g:['gain','strength','endurance','health'],how:['Triturar a aveia, o ovo, as claras e a banana e dourar numa frigideira antiaderente. Servir com iogurte.','Blend the oats, egg, egg whites and banana, cook in a non-stick pan and top with yoghurt.'],i:[['oats',50,'c'],['egg',55],['eggwhite',80,'p'],['banana',120],['greek',80,'p'],['cinnamon',1]]},
  {s:'b',pt:'Ovos mexidos em torradas',en:'Scrambled eggs on toast',g:['lose','gain','strength','tone'],how:['Mexer os ovos em lume brando e servir sobre o pão torrado, com tomate.','Scramble the eggs over low heat and serve on toast with tomato.'],i:[['egg',110],['eggwhite',60,'p'],['bread',70,'c'],['tomato',100],['oliveoil',4]]},
  {s:'b',pt:'Taça de iogurte grego com fruta e granola',en:'Greek yoghurt bowl with fruit and granola',g:['lose','tone','health'],how:['Juntar tudo numa taça e já está.','Layer everything in a bowl. Done.'],i:[['greek',220,'p'],['granola',35,'c'],['berries',120],['honey',8]]},
  {s:'b',pt:'Papas de aveia com chocolate',en:'Chocolate porridge',g:['gain','strength','endurance'],how:['Cozer a aveia no leite com o cacau; fora do lume, juntar a proteína e a banana.','Cook the oats in milk with cocoa; off the heat, stir in the protein and banana.'],i:[['oats',55,'c'],['milk',220],['whey',15,'p'],['banana',80],['cocoa',6]]},
  {s:'b',pt:'Tosta mista leve com fruta',en:'Light ham and cheese toastie with fruit',g:['lose','tone','health'],how:['Tostar o pão com o fiambre e o queijo, sem manteiga.','Toast the bread with ham and cheese, no butter.'],i:[['bread',70,'c'],['ham',50,'p'],['cheese',30],['orange',160]]},
  {s:'b',pt:'Batido de banana e morango',en:'Banana and strawberry smoothie',g:['gain','endurance'],how:['Triturar tudo com gelo. Ótimo para quem tem pouco tempo.','Blend everything with ice. Great when you are short of time.'],i:[['milk',250],['greek',150,'p'],['banana',120],['berries',100],['oats',30,'c']]},
  {s:'b',pt:'Torradas com queijo fresco e fruta',en:'Fresh cheese toast with fruit',g:['health','endurance','tone'],how:['Barrar o pão com o queijo fresco batido e acompanhar com fruta.','Spread the quark on toast and serve with fruit.'],i:[['bread',70,'c'],['cottage',150,'p'],['kiwi',75],['berries',80]]},
  {s:'b',pt:'Papas de aveia com banana e proteína vegetal',en:'Banana porridge with plant protein',g:['gain','lose','tone','strength','endurance','health'],how:['Cozer a aveia na bebida vegetal e juntar a proteína no fim.','Cook the oats in the plant drink and stir in the protein at the end.'],i:[['oats',55,'c'],['peadrink',250],['peaprotein',20,'p'],['banana',100],['chia',8]]},
  {s:'b',pt:'Batido proteico de frutos vermelhos',en:'Berry protein smoothie',g:['lose','tone','endurance'],how:['Triturar tudo com gelo.','Blend everything with ice.'],i:[['peadrink',300],['peaprotein',25,'p'],['berries',150],['banana',80],['oats',25,'c']]},
  {s:'b',pt:'Torradas de abacate e húmus',en:'Avocado and hummus toast',g:['health','tone','endurance'],how:['Barrar o pão com húmus e juntar abacate, tomate e sementes.','Spread hummus on toast and top with avocado, tomato and seeds.'],i:[['bread',70,'c'],['hummus',60,'p'],['avocado',40],['tomato',100],['seeds',10,'p']]},
  {s:'b',pt:'Tofu mexido em torradas',en:'Tofu scramble on toast',g:['lose','gain','strength','tone'],how:['Esmagar o tofu e salteá-lo com curcuma, alho e espinafres.','Crumble the tofu and fry with turmeric, garlic and spinach.'],i:[['tofu',150,'p'],['bread',70,'c'],['spinach',60],['oliveoil',5]]},
  /* almoços e jantares */
  {s:'m',pt:'Frango grelhado com arroz e salada',en:'Grilled chicken with rice and salad',g:['lose','gain','strength','tone','health','endurance'],how:['Temperar o frango com alho, limão e ervas e grelhar 5–6 min de cada lado.','Season the chicken with garlic, lemon and herbs and grill 5–6 min per side.'],i:[['chicken',140,'p'],['rice',170,'c'],['salad',150],['oliveoil',8],['herbs',5]]},
  {s:'m',pt:'Massa à bolonhesa',en:'Spaghetti bolognese',g:['gain','strength','endurance'],how:['Refogar cebola e alho, dourar a carne e juntar o tomate. Deixar apurar 15 min.','Soften onion and garlic, brown the mince, add tomato and simmer 15 min.'],i:[['beefmince',130,'p'],['pasta',200,'c'],['tomatosauce',150],['vegmix',80],['oliveoil',5]]},
  {s:'m',pt:'Hambúrguer caseiro no pão com salada',en:'Home-made burger in a bun with salad',g:['gain','strength','health'],how:['Moldar só a carne temperada e grelhar. Montar com alface, tomate e cebola.','Shape the seasoned mince and grill. Build with lettuce, tomato and onion.'],i:[['beefmince',130,'p'],['bun',70],['cheese',20],['salad',120],['potato',100,'c']]},
  {s:'m',pt:'Bitoque saudável com batata no forno',en:'Lighter steak, egg and oven chips',g:['gain','strength'],how:['Batata em gomos no forno (sem fritar), bife grelhado e ovo estrelado com pouco azeite.','Oven-bake potato wedges, grill the steak and fry the egg in very little oil.'],i:[['steak',120,'p'],['egg',55],['potato',220,'c'],['salad',150],['oliveoil',8]]},
  {s:'m',pt:'Bacalhau à Brás mais leve',en:'Lighter bacalhau à Brás',g:['lose','tone','gain','health'],how:['Fazer a batata em palitos finos no forno, em vez de batata palha frita. Envolver o ovo em lume brando.','Oven-bake thin matchstick potatoes instead of frying them and fold in the egg gently.'],i:[['cod',130,'p'],['egg',110],['potato',180,'c'],['vegmix',80],['oliveoil',8],['salad',100]]},
  {s:'m',pt:'Salmão no forno com batata e brócolos',en:'Baked salmon with potatoes and broccoli',g:['health','tone','endurance','gain'],how:['Levar ao forno a 200 °C durante 15–18 min com limão.','Bake at 200 °C for 15–18 min with lemon.'],i:[['salmon',130,'p'],['potato',220,'c'],['broccoli',180],['oliveoil',4],['herbs',5]]},
  {s:'m',pt:'Massa com atum e tomate',en:'Tuna and tomato pasta',g:['endurance','gain','lose'],how:['Aquecer o molho com o atum e envolver na massa. Pronto em 15 minutos.','Warm the sauce with the tuna and toss with pasta. Ready in 15 minutes.'],i:[['tuna',110,'p'],['pasta',200,'c'],['tomatosauce',150],['spinach',50],['oliveoil',7]]},
  {s:'m',pt:'Wrap de frango',en:'Chicken wrap',g:['lose','tone','health'],how:['Saltear o frango em tiras e enrolar com salada e um pouco de iogurte como molho.','Stir-fry chicken strips and roll with salad, using yoghurt as the sauce.'],i:[['chicken',120,'p'],['wrap',124,'c'],['salad',150],['greek',50],['avocado',30]]},
  {s:'m',pt:'Caril de frango com arroz',en:'Chicken curry with rice',g:['gain','endurance','health'],how:['Dourar o frango, juntar caril e tomate e envolver o iogurte fora do lume.','Brown the chicken, add curry and tomato, stir in the yoghurt off the heat.'],i:[['chicken',130,'p'],['rice',180,'c'],['tomatosauce',100],['greek',60],['vegmix',100],['oliveoil',8],['curry',5]]},
  {s:'m',pt:'Strogonoff de frango leve',en:'Light chicken stroganoff',g:['lose','tone','gain'],how:['Trocar as natas por iogurte grego, junto fora do lume.','Swap cream for Greek yoghurt, added off the heat.'],i:[['chicken',130,'p'],['rice',150,'c'],['mushroom',120],['greek',80],['tomatosauce',60],['oliveoil',8]]},
  {s:'m',pt:'Pizza caseira de frango',en:'Home-made chicken pizza',g:['gain','health','tone'],how:['Cobrir a base com molho, frango e mozarela e levar ao forno 10 min a 220 °C.','Top the base with sauce, chicken and mozzarella and bake 10 min at 220 °C.'],i:[['pita',140,'c'],['tomatosauce',80],['chicken',80,'p'],['mozzarella',50],['mushroom',60],['salad',100]]},
  {s:'m',pt:'Febras grelhadas com arroz e feijão',en:'Grilled pork steaks with rice and beans',g:['gain','strength'],how:['Marinar com alho e limão, grelhar e servir com arroz e feijão.','Marinate with garlic and lemon, grill, and serve with rice and beans.'],i:[['pork',130,'p'],['rice',140,'c'],['beans',100],['salad',150],['oliveoil',6]]},
  {s:'m',pt:'Peru no forno com batata-doce',en:'Roast turkey with sweet potato',g:['lose','tone','strength'],how:['Assar o peru com ervas e a batata-doce em cubos no mesmo tabuleiro.','Roast the turkey with herbs and the cubed sweet potato in one tray.'],i:[['turkey',140,'p'],['sweetpotato',220,'c'],['broccoli',150],['oliveoil',8],['herbs',5]]},
  {s:'m',pt:'Camarão salteado com massa e alho',en:'Garlic prawn pasta',g:['endurance','lose','tone'],how:['Saltear o camarão com alho e envolver na massa com um pouco da água da cozedura.','Sauté the prawns with garlic and toss with pasta and a splash of cooking water.'],i:[['shrimp',150,'p'],['pasta',180,'c'],['tomato',100],['spinach',60],['oliveoil',10],['herbs',5]]},
  {s:'m',pt:'Pescada no forno com batata e legumes',en:'Baked hake with potatoes and vegetables',g:['lose','tone','health'],how:['Assar com tomate, cebola e pimento a 190 °C durante 25 min.','Bake with tomato, onion and pepper at 190 °C for 25 min.'],i:[['hake',170,'p'],['potato',220,'c'],['vegmix',180],['oliveoil',10],['herbs',5]]},
  {s:'m',pt:'Burrito bowl de frango',en:'Chicken burrito bowl',g:['gain','strength','endurance','lose'],how:['Montar numa taça: arroz, feijão, frango temperado, tomate e abacate.','Build in a bowl: rice, beans, seasoned chicken, tomato and avocado.'],i:[['chicken',110,'p'],['rice',130,'c'],['beans',100],['tomato',100],['salad',80],['avocado',40]]},
  {s:'m',pt:'Omelete de queijo com batata e salada',en:'Cheese omelette with potatoes and salad',g:['health','tone','strength'],how:['Bater ovos e claras, cozinhar em lume brando e juntar o queijo no fim.','Whisk eggs and whites, cook gently and add the cheese at the end.'],i:[['egg',110],['eggwhite',120,'p'],['cheese',25],['potato',200,'c'],['salad',150],['oliveoil',7]]},
  {s:'m',pt:'Pizza caseira vegetariana',en:'Home-made veggie pizza',g:['gain','health','endurance'],how:['Cobrir a base com molho, legumes e mozarela e levar ao forno 10 min a 220 °C.','Top the base with sauce, vegetables and mozzarella and bake 10 min at 220 °C.'],i:[['pita',140,'c'],['tomatosauce',90],['mozzarella',90,'p'],['mushroom',80],['vegmix',80],['salad',100]]},
  {s:'m',pt:'Massa com espinafres e queijo fresco',en:'Spinach and fresh cheese pasta',g:['health','endurance','tone'],how:['Envolver a massa com espinafres salteados e queijo fresco batido.','Toss the pasta with wilted spinach and quark.'],i:[['pasta',190,'c'],['cottage',150,'p'],['spinach',120],['cheese',20],['oliveoil',7]]},
  {s:'m',pt:'Tofu salteado com arroz e legumes',en:'Tofu stir-fry with rice and vegetables',g:['lose','gain','tone','strength','health'],how:['Dourar o tofu em cubos, juntar os legumes e um pouco de molho de tomate.','Brown the cubed tofu, add the vegetables and a little tomato sauce.'],i:[['tofu',200,'p'],['rice',160,'c'],['broccoli',120],['vegmix',100],['oliveoil',6]]},
  {s:'m',pt:'Bolonhesa de lentilhas',en:'Lentil bolognese',g:['lose','gain','endurance','health','tone','strength'],how:['Fazer como uma bolonhesa, trocando a carne por lentilhas.','Make it like a bolognese, swapping the mince for lentils.'],i:[['lentils',200,'p'],['pasta',150,'c'],['tomatosauce',150],['vegmix',80],['oliveoil',7]]},
  {s:'m',pt:'Caril de grão-de-bico com arroz',en:'Chickpea curry with rice',g:['gain','endurance','health','lose'],how:['Refogar cebola, juntar caril, tomate, grão e espinafres e apurar 10 min.','Soften onion, add curry, tomato, chickpeas and spinach and simmer 10 min.'],i:[['chickpeas',180,'p'],['rice',130,'c'],['tomatosauce',150],['spinach',80],['oliveoil',7],['curry',5]]},
  {s:'m',pt:'Chili de feijão com arroz',en:'Bean chilli with rice',g:['gain','strength','endurance','lose','tone'],how:['Cozinhar o feijão com tomate, pimento, cominhos e um pouco de picante.','Cook the beans with tomato, pepper, cumin and a little chilli.'],i:[['beans',220,'p'],['rice',130,'c'],['tomatosauce',120],['vegmix',100],['avocado',30]]},
  {s:'m',pt:'Hambúrguer de feijão no pão com batata-doce',en:'Bean burger with sweet potato',g:['gain','health','tone'],how:['Esmagar o feijão com cebola e especiarias, moldar e dourar. Batata-doce no forno.','Mash the beans with onion and spices, shape and brown. Oven-bake the sweet potato.'],i:[['beans',170,'p'],['bun',70],['sweetpotato',150,'c'],['salad',100],['avocado',30],['oliveoil',5]]},
  {s:'m',pt:'Taça de quinoa com grão e legumes',en:'Quinoa and chickpea bowl',g:['lose','tone','health','endurance'],how:['Juntar a quinoa fria com grão, legumes crus, azeite e limão.','Toss cold quinoa with chickpeas, raw vegetables, olive oil and lemon.'],i:[['quinoa',170,'c'],['chickpeas',140,'p'],['salad',150],['seeds',12,'p'],['oliveoil',8]]},
  {s:'m',pt:'Estufado de lentilhas com batata',en:'Lentil and potato stew',g:['lose','health','endurance','tone','gain'],how:['Cozinhar tudo no mesmo tacho. Fica ainda melhor no dia seguinte.','Cook everything in one pot. Even better the next day.'],i:[['lentils',230,'p'],['potato',150,'c'],['vegmix',150],['tomatosauce',80],['oliveoil',8]]},
  {s:'m',pt:'Bolonhesa de soja',en:'Soy mince bolognese',g:['lose','gain','strength','tone','endurance'],how:['Hidratar a soja, temperar bem e deixar apurar no molho de tomate.','Rehydrate the soy, season well and simmer in the tomato sauce.'],i:[['soymince',200,'p'],['pasta',160,'c'],['tomatosauce',150],['vegmix',80],['oliveoil',8]]},
  {s:'m',pt:'Seitan grelhado com batata e salada',en:'Grilled seitan with potatoes and salad',g:['lose','gain','strength','tone'],how:['Grelhar o seitan com alho e limão; batata no forno.','Grill the seitan with garlic and lemon; oven-bake the potatoes.'],i:[['seitan',160,'p'],['potato',220,'c'],['salad',150],['oliveoil',10],['herbs',5]]},
  {s:'m',pt:'Burrito bowl de soja',en:'Soy burrito bowl',g:['gain','strength','lose','endurance'],how:['Saltear a soja com especiarias e montar com arroz, feijão e tomate.','Fry the soy with spices and build with rice, beans and tomato.'],i:[['soymince',150,'p'],['rice',130,'c'],['beans',80],['tomato',100],['salad',80],['avocado',30]]},
  /* lanches */
  {s:'l',pt:'Iogurte grego com fruta',en:'Greek yoghurt with fruit',g:['lose','tone','health','gain','strength','endurance'],how:['Juntar a fruta ao iogurte.','Add the fruit to the yoghurt.'],i:[['greek',170,'p'],['berries',100],['honey',8,'c']]},
  {s:'l',pt:'Pão com queijo fresco e fiambre de peru',en:'Bread with fresh cheese and turkey ham',g:['lose','strength','tone'],how:['Um clássico rápido para levar.','A quick classic to take with you.'],i:[['bread',35,'c'],['freshcheese',50],['ham',40,'p']]},
  {s:'l',pt:'Batido de proteína com banana',en:'Protein shake with banana',g:['gain','strength','endurance'],how:['Ideal depois do treino.','Ideal after training.'],i:[['whey',25,'p'],['milk',200],['banana',120,'c']]},
  {s:'l',pt:'Tostas de arroz com manteiga de amendoim',en:'Rice cakes with peanut butter',g:['gain','endurance'],how:['Barrar e juntar rodelas de banana.','Spread and top with banana slices.'],i:[['ricecake',18,'c'],['peanutbutter',15],['banana',80]]},
  {s:'l',pt:'Maçã com amêndoas',en:'Apple with almonds',g:['lose','health','tone'],how:['Um punhado pequeno de amêndoas chega.','A small handful of almonds is enough.'],i:[['apple',150,'c'],['almonds',20,'p']]},
  {s:'l',pt:'Queijo fresco batido com fruta',en:'Quark with fruit',g:['lose','tone','strength'],how:['Cremoso e rico em proteína.','Creamy and high in protein.'],i:[['cottage',180,'p'],['berries',100],['honey',8,'c']]},
  {s:'l',pt:'Wrap pequeno de atum',en:'Small tuna wrap',g:['gain','endurance','strength'],how:['Misturar o atum com um pouco de iogurte e enrolar.','Mix the tuna with a little yoghurt and roll up.'],i:[['wrap',62],['tuna',60,'p'],['salad',60],['greek',30]]},
  {s:'l',pt:'Húmus com palitos de legumes',en:'Hummus with veg sticks',g:['lose','health','tone'],how:['Cortar os legumes de véspera para estarem à mão.','Chop the veg the night before so it is ready.'],i:[['hummus',60,'p'],['carrot',150],['ricecake',18,'c']]},
  {s:'l',pt:'Batido vegetal de banana',en:'Plant-based banana shake',g:['gain','strength','endurance','lose','tone'],how:['Ideal depois do treino.','Ideal after training.'],i:[['peaprotein',22,'p'],['peadrink',220],['banana',100,'c']]},
  {s:'l',pt:'Fruta com sementes de abóbora',en:'Fruit with pumpkin seeds',g:['health','tone','lose'],how:['Simples e fácil de transportar.','Simple and easy to carry.'],i:[['banana',100,'c'],['seeds',20,'p']]},
  {s:'l',pt:'Tostas de arroz com abacate e tomate',en:'Rice cakes with avocado and tomato',g:['health','endurance'],how:['Temperar com pimenta e orégãos.','Season with pepper and oregano.'],i:[['ricecake',27,'c'],['avocado',50],['tomato',80],['seeds',8,'p']]},
  {s:'l',pt:'Edamame e fruta',en:'Edamame and fruit',g:['lose','tone','health','strength'],how:['Cozer o edamame 5 minutos e temperar com um pouco de sal.','Boil the edamame for 5 minutes and add a pinch of salt.'],i:[['edamame',100,'p'],['apple',150,'c']]},
  /* ceias */
  {s:'c',pt:'Queijo fresco batido com canela',en:'Quark with cinnamon',g:['gain','strength','lose','tone'],how:['Proteína de digestão lenta antes de dormir.','Slow-digesting protein before bed.'],i:[['cottage',150,'p'],['cinnamon',1],['berries',60,'c']]},
  {s:'c',pt:'Iogurte grego com cacau',en:'Greek yoghurt with cocoa',g:['gain','lose','tone'],how:['Sabe a sobremesa de chocolate.','Tastes like a chocolate dessert.'],i:[['greek',150,'p'],['cocoa',5],['honey',6,'c']]},
  {s:'c',pt:'Copo de leite e tostas de arroz',en:'Glass of milk and rice cakes',g:['endurance','health'],how:['Leve e reconfortante.','Light and comforting.'],i:[['milk',200,'p'],['ricecake',18,'c']]},
  {s:'c',pt:'Pudim de chia',en:'Chia pudding',g:['health','tone','endurance'],how:['Deixar a chia hidratar na bebida vegetal pelo menos 20 min.','Let the chia soak in the plant drink for at least 20 min.'],i:[['peadrink',150],['chia',12],['berries',60,'c'],['peaprotein',8,'p']]},
  {s:'c',pt:'Batido de proteína vegetal',en:'Plant protein shake',g:['gain','strength'],how:['Agitar bem com bebida vegetal fria.','Shake well with cold plant drink.'],i:[['peaprotein',18,'p'],['peadrink',150],['cinnamon',1],['kiwi',75]]},
  {s:'c',pt:'Kiwi com sementes',en:'Kiwi with seeds',g:['lose','health'],how:['Leve e rico em fibra.','Light and rich in fibre.'],i:[['kiwi',150,'c'],['seeds',12,'p']]}
];

/* ---------- Dietas, alergias e gostos ---------- */
function mpBanned(r){
  const b=new Set(r.allergies);
  const add=(...x)=>x.forEach(v=>b.add(v));
  if(r.diet.includes('vegan'))add('meat','fish','shellfish','egg','dairy','honey');
  if(r.diet.includes('vegetarian'))add('meat','fish','shellfish');
  if(r.diet.includes('pescatarian')||r.diet.includes('nomeat'))add('meat');
  if(r.dislikes.includes('meat'))add('meat');
  if(r.dislikes.includes('fish'))add('fish');
  return b;
}
/* Devolve o nome a usar para o alimento, ou null se este membro não o pode (ou não quer) comer.
   A alergia ao leite exclui todos os lacticínios; só a intolerância à lactose usa as versões sem lactose. */
function mpFoodName(key,r,banned){
  const f=MP_FOODS[key];
  if(f.t.some(t=>banned.has(t))||f.d.some(d=>r.dislikes.includes(d)))return null;
  if(f.t.includes('gluten')&&r.diet.includes('gluten'))return f.gf||null;
  if(f.t.includes('dairy')&&r.diet.includes('lactose'))return f.lf||null;
  return [f.pt,f.en];
}

/* ---------- Porções ---------- */
const MP_PINCH=['cinnamon','curry','herbs'];
/* O máximo que faz sentido num prato (gramas). O que faltar em calorias vem de um pouco mais de azeite. */
const MP_MAX={rice:300,pasta:300,potato:380,sweetpotato:320,quinoa:280,oats:100,granola:60,bread:105,ricecake:54,honey:20,banana:240,
  greek:300,cottage:280,chicken:220,turkey:220,hake:260,shrimp:220,eggwhite:200,tofu:260,lentils:350,beans:300,chickpeas:280,peaprotein:35,whey:35};
const MP_MAX_OIL=20;
function mpPortion(recipe,kcal,protein){
  const sum=role=>recipe.i.reduce((a,[k,g,x])=>{if((x||'x')===role){const n=MP_FOODS[k].n;a[0]+=n[0]*g/100;a[1]+=n[1]*g/100;}return a;},[0,0]);
  const P=sum('p'),C=sum('c'),X=sum('x'),clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  let kp=1,kc=1;
  /* Alternar entre os dois ajustes aproxima ao mesmo tempo a proteína e as calorias. */
  for(let n=0;n<8;n++){
    if(P[1])kp=clamp((protein-X[1]-kc*C[1])/P[1],0.5,2);
    if(C[0])kc=clamp((kcal-X[0]-kp*P[0])/C[0],0.3,2.6);
  }
  /* Se mesmo assim passar das calorias, as calorias têm prioridade (acontece com as leguminosas). */
  if(P[0]&&X[0]+kc*C[0]+kp*P[0]>kcal*1.05)kp=clamp((kcal-X[0]-kc*C[0])/P[0],0.4,kp);
  const total=[0,0,0,0];
  const items=recipe.i.map(([k,g,role])=>{
    const f=MP_FOODS[k];let grams=Math.min(g*(role==='p'?kp:role==='c'?kc:1),MP_MAX[k]||Infinity),units=null;
    if(f.u){units=Math.max(1,Math.round(grams/f.u[0]));grams=units*f.u[0];}
    else if(!MP_PINCH.includes(k))grams=grams<30?Math.max(2,Math.round(grams)):Math.round(grams/5)*5;
    f.n.forEach((v,i)=>total[i]+=v*grams/100);
    return {key:k,grams,units};
  });
  const oil=items.find(x=>x.key==='oliveoil');
  if(oil&&total[0]<kcal){
    const extra=Math.round(Math.min(MP_MAX_OIL-oil.grams,(kcal-total[0])/MP_FOODS.oliveoil.n[0]*100));
    if(extra>0){oil.grams+=extra;MP_FOODS.oliveoil.n.forEach((v,i)=>total[i]+=v*extra/100);}
  }
  return {items,kcal:Math.round(total[0]),protein:Math.round(total[1]),carbs:Math.round(total[2]),fat:Math.round(total[3])};
}
function mpAmountText(it){
  const f=MP_FOODS[it.key];
  if(MP_PINCH.includes(it.key))return SG.L('q.b.','to taste');
  if(it.units)return it.units+' '+(it.units===1?SG.L(f.u[1],f.u[3]):SG.L(f.u[2],f.u[4]));
  return it.grams+(['milk','peadrink','oliveoil'].includes(it.key)?' ml':' g');
}
/* As receitas que este membro pode comer numa refeição, da que melhor encaixa para a pior. */
function mpRank(slot,kcal,protein,r,banned){
  return MP_RECIPES.filter(x=>x.s===slot).map(recipe=>{
    const names=recipe.i.map(([k])=>mpFoodName(k,r,banned));
    if(names.some(n=>!n))return null;
    const p=mpPortion(recipe,kcal,protein);
    const score=Math.abs(p.kcal-kcal)/kcal*2+Math.max(0,protein-p.protein)/protein+(recipe.g.includes(r.goal)?0:0.35);
    const main=(recipe.i.find(i=>i[2]==='p')||recipe.i[0])[0];
    return {recipe,names,p,score,main};
  }).filter(Boolean).sort((a,b)=>a.score-b.score);
}
/* Escolhe 3 opções variadas (proteínas diferentes), sem repetir pratos já usados no mesmo dia quando possível.
   "page" mostra o conjunto seguinte. */
function mpChoose(ranked,used,page){
  const fresh=ranked.filter(o=>!used.has(o.recipe.en));
  const rest=(fresh.length>=3?fresh:ranked).slice(),ordered=[];
  while(rest.length){
    const taken=new Set();
    for(let i=0;i<rest.length&&taken.size<3;i++){if(taken.has(rest[i].main))continue;taken.add(rest[i].main);ordered.push(rest.splice(i--,1)[0]);}
  }
  const out=[];
  for(let i=0;i<Math.min(3,ordered.length);i++)out.push(ordered[(page*3+i)%ordered.length]);
  out.forEach(o=>used.add(o.recipe.en));
  return out;
}
function mpNutrition(r,met,page=0){
  /* Quem precisa de muitas calorias come mais vezes, em vez de pratos enormes. */
  const meals=r.meals||(met.kcal>=3100?6:r.goal==='gain'||met.kcal>=2600?5:4);
  const layouts={3:[['breakfast',.3],['lunch',.4],['dinner',.3]],4:[['breakfast',.25],['lunch',.35],['snack',.12],['dinner',.28]],5:[['breakfast',.22],['snack',.1],['lunch',.3],['snack',.12],['dinner',.26]],6:[['breakfast',.2],['snack',.1],['lunch',.28],['snack',.12],['dinner',.23],['supper',.07]]};
  const names={breakfast:['Pequeno-almoço','Breakfast'],lunch:['Almoço','Lunch'],dinner:['Jantar','Dinner'],snack:['Lanche','Snack'],supper:['Ceia','Late snack']};
  const slot={breakfast:'b',lunch:'m',dinner:'m',snack:'l',supper:'c'};
  const times={3:['08:00','13:00','20:00'],4:['08:00','13:00','16:30','20:00'],5:['07:30','10:30','13:00','16:30','20:00'],6:['07:30','10:30','13:00','16:30','19:30','22:00']}[meals];
  const weight={breakfast:1,lunch:1.35,dinner:1.35,snack:.65,supper:.6};
  const totalWeight=layouts[meals].reduce((a,[k])=>a+weight[k],0);
  const banned=mpBanned(r),used=new Set();
  return layouts[meals].map(([kind,share],i)=>{
    const kcal=met.kcal*share,protein=met.protein*weight[kind]/totalWeight;
    let label=SG.L(...names[kind]);
    if(kind==='snack'&&i<2)label=SG.L('Meio da manhã','Mid-morning');
    const options=mpChoose(mpRank(slot[kind],kcal,protein,r,banned),used,page).map(o=>({
      title:SG.L(o.recipe.pt,o.recipe.en),how:SG.L(...o.recipe.how),kcal:o.p.kcal,protein:o.p.protein,carbs:o.p.carbs,fat:o.p.fat,
      keys:o.p.items.map(it=>it.key),
      items:o.p.items.map((it,n)=>({name:SG.L(o.names[n][0],o.names[n][1]),amount:mpAmountText(it)}))
    }));
    return {time:times[i],label,kind,kcal:Math.round(kcal/10)*10,protein:Math.round(protein),options};
  });
}
