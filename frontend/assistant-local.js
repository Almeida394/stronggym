/* Strongym — Assistente: modo básico, sem IA.
   Funciona sempre, mesmo sem chave nem servidor, e usa o motor do My Plan (myplan.js e myplan-food.js):
   1) Refeições que o cliente tem vontade de comer -> versão saudável, com quantidades ajustadas às calorias e à proteína
      do plano dele e respeitando a dieta e as alergias.
   2) Melhorar o plano de treino (em casa ou no ginásio): analisa o plano, propõe ajustes e aplica-os com botões
      (mais ou menos dias, duração, foco muscular, local, nível), com a opção de desfazer.
   3) As dúvidas mais comuns de ginásio e nutrição.
   Com a IA ligada, o assistente responde a qualquer pergunta (ver assistant.js); o que muda o plano continua a ser feito aqui. */
'use strict';
const alL=(pt,en)=>SG.L(pt,en);
const alNorm=t=>mpNorm(t).replace(/\s+/g,' ').trim();

/* ---------- O cliente e o plano ---------- */
const AL_DEFAULT={kcal:2000,protein:110,carbs:230,fat:65,water:2.5};
function alPlan(){
  try{
    const saved=mpLoad();
    if(saved.profile&&saved.goalText&&saved.where)return {saved,plan:mpPlan(saved,0)};
  }catch(_){/* sem plano */}
  return null;
}
function alTarget(){
  const p=alPlan();
  return p?{r:p.plan.r,met:p.plan.met,has:true}:{r:{goal:'health',diet:[],allergies:[],dislikes:[],level:'beginner',days:3,minutes:45,focus:[],place:'gym',equipment:[],injuries:[]},met:AL_DEFAULT,has:false};
}
const alGoalName=g=>alL(...(MP_LABEL.goal[g]||MP_LABEL.goal.health));

/* ---------- 1) Vontades -> versão saudável ---------- */
/* share: parte do dia que a refeição ocupa · v: versões, da preferida à alternativa (a 1.ª que o cliente pode comer).
   i: [alimento, gramas de base, papel] como em MP_RECIPES ('p' ajusta-se à proteína, 'c' às calorias). */
const AL_CRAVINGS=[
  {id:'pizza',re:/\bpizza|pizzas\b/,pt:'Pizza',en:'Pizza',share:.32,
   why:['Base integral fina, mais legumes, proteína magra e menos queijo: menos gordura saturada, mais fibra e mais proteína.','A thin wholemeal base, more vegetables, lean protein and less cheese: less saturated fat, more fibre and more protein.'],
   v:[{pt:'Pizza de pita com frango e mozarela',en:'Pitta pizza with chicken and mozzarella',how:['Barrar a pita com o molho, juntar o frango desfiado, os legumes e a mozarela e levar ao forno a 200 ºC durante 8–10 minutos.','Spread the sauce on the pitta, top with shredded chicken, vegetables and mozzarella and bake at 200 ºC for 8–10 minutes.'],i:[['pita',70,'c'],['tomatosauce',60],['chicken',90,'p'],['mozzarella',50],['vegmix',60],['oliveoil',4]]},
      {pt:'Pizza de pita com tofu e cogumelos',en:'Pitta pizza with tofu and mushrooms',how:['Barrar a pita com o molho, juntar o tofu esfarelado, os cogumelos e os legumes e levar ao forno a 200 ºC durante 8–10 minutos.','Spread the sauce on the pitta, top with crumbled tofu, mushrooms and vegetables and bake at 200 ºC for 8–10 minutes.'],i:[['pita',70,'c'],['tomatosauce',60],['tofu',120,'p'],['mushroom',70],['vegmix',60],['oliveoil',5]]},
      {pt:'Pizza de pita com grão-de-bico e legumes',en:'Pitta pizza with chickpeas and vegetables',how:['Barrar a pita com o molho, juntar o grão-de-bico ligeiramente esmagado e os legumes e levar ao forno a 200 ºC durante 8–10 minutos.','Spread the sauce on the pitta, top with lightly mashed chickpeas and vegetables and bake at 200 ºC for 8–10 minutes.'],i:[['pita',70,'c'],['tomatosauce',60],['chickpeas',170,'p'],['vegmix',70],['oliveoil',5]]}]},
  {id:'burger',re:/hamburguer|hamburger|burger|cheeseburger/,pt:'Hambúrguer',en:'Burger',share:.32,
   why:['Carne magra grelhada em vez de frita, pão integral e muita salada: menos gordura e mais fibra.','Grilled lean meat instead of fried, wholemeal bun and plenty of salad: less fat and more fibre.'],
   v:[{pt:'Hambúrguer de vaca magra com salada',en:'Lean beef burger with salad',how:['Formar o hambúrguer com a carne, grelhar 4 minutos de cada lado e montar no pão com a salada e o tomate.','Shape the patty, grill 4 minutes per side and build it in the bun with salad and tomato.'],i:[['bun',70,'c'],['beefmince',130,'p'],['salad',80],['tomato',60],['cheese',20]]},
      {pt:'Hambúrguer de feijão e aveia',en:'Bean and oat burger',how:['Esmagar o feijão com a aveia, temperar e grelhar 4 minutos de cada lado. Montar no pão com a salada e o abacate.','Mash the beans with the oats, season and grill 4 minutes per side. Build in the bun with salad and avocado.'],i:[['bun',70,'c'],['beans',170,'p'],['oats',25],['salad',80],['avocado',30]]}]},
  {id:'lasagna',re:/lasanha|lasagna|lasagne/,pt:'Lasanha',en:'Lasagne',share:.32,
   why:['Menos queijo e molho cremoso, mais legumes e proteína magra: a mesma ideia com menos calorias.','Less cheese and creamy sauce, more vegetables and lean protein: the same idea with fewer calories.'],
   v:[{pt:'Lasanha rápida de massa e carne magra',en:'Quick lasagne with lean mince',how:['Cozer a massa, misturar com a carne salteada no molho e os legumes, cobrir com queijo fresco e gratinar 10 minutos.','Cook the pasta, mix with the mince fried in the sauce and the vegetables, top with fresh cheese and bake for 10 minutes.'],i:[['pasta',150,'c'],['beefmince',110,'p'],['tomatosauce',120],['vegmix',80],['cottage',50]]},
      {pt:'Lasanha de lentilhas e legumes',en:'Lentil and vegetable lasagne',how:['Cozer a massa e misturar com as lentilhas, o molho e os legumes. Levar ao forno 10 minutos.','Cook the pasta and mix with the lentils, sauce and vegetables. Bake for 10 minutes.'],i:[['pasta',150,'c'],['lentils',150,'p'],['tomatosauce',120],['vegmix',80],['spinach',60]]}]},
  {id:'francesinha',re:/francesinha/,pt:'Francesinha',en:'Francesinha',share:.34,
   why:['Pão integral, carnes magras e molho de tomate em vez de molho de cerveja e muito queijo: mantém o sabor com muito menos gordura.','Wholemeal bread, lean meats and a tomato sauce instead of beer sauce and lots of cheese: the flavour with far less fat.'],
   v:[{pt:'Francesinha leve de peru',en:'Light turkey francesinha',how:['Tostar o pão, montar com o peru e o fiambre, cobrir com o queijo e gratinar. Servir com o molho de tomate quente e o ovo.','Toast the bread, build with turkey and ham, top with cheese and grill. Serve with hot tomato sauce and the egg.'],i:[['bread',90,'c'],['turkey',100,'p'],['ham',40],['cheese',30],['tomatosauce',100],['egg',55]]},
      {pt:'Tosta de ovo e queijo com molho de tomate',en:'Egg and cheese toast with tomato sauce',how:['Tostar o pão, cobrir com o ovo mexido e o queijo e gratinar. Servir com o molho de tomate quente.','Toast the bread, top with scrambled egg and cheese and grill. Serve with hot tomato sauce.'],i:[['bread',90,'c'],['egg',110],['eggwhite',80,'p'],['cheese',30],['tomatosauce',100]]}]},
  {id:'cod',re:/bacalhau|bacalao|salt cod|\bcod\b/,pt:'Bacalhau à Brás ou com natas',en:'Salt cod dishes',share:.32,
   why:['Batata assada em vez de frita e creme de iogurte em vez de natas: o bacalhau já é magro e fica muito mais leve.','Baked potato instead of fried and yoghurt cream instead of cream: salt cod is already lean and this makes it much lighter.'],
   v:[{pt:'Bacalhau à Brás mais leve',en:'Lighter salt cod à Brás',how:['Saltear a cebola, juntar o bacalhau e a batata cozida em cubos e envolver com os ovos batidos em lume brando.','Fry the onion, add the cod and diced boiled potato and stir in the beaten eggs over low heat.'],i:[['cod',150,'p'],['potato',200,'c'],['egg',55],['vegmix',60],['oliveoil',8]]},
      {pt:'Bacalhau com natas de iogurte',en:'Salt cod with yoghurt cream',how:['Saltear o bacalhau com a cebola, juntar a batata cozida e o iogurte grego em vez das natas e gratinar 10 minutos.','Fry the cod with the onion, add boiled potato and Greek yoghurt instead of cream and bake for 10 minutes.'],i:[['cod',150,'p'],['potato',200,'c'],['greek',90],['vegmix',60],['spinach',50],['oliveoil',5]]},
      {pt:'Grão à Brás (sem peixe nem ovo)',en:'Chickpeas à Brás (no fish or egg)',how:['Saltear a cebola, juntar o grão-de-bico e a batata cozida em cubos e temperar com ervas e limão.','Fry the onion, add the chickpeas and diced boiled potato and season with herbs and lemon.'],i:[['chickpeas',200,'p'],['potato',200,'c'],['vegmix',70],['oliveoil',8],['herbs',3]]}]},
  {id:'fries',re:/batata(s)? fritas?|fritas\b|french fries|\bfries\b|\bchips\b/,pt:'Batatas fritas',en:'Chips',share:.18,
   why:['Assadas no forno com pouco azeite levam muito menos gordura do que fritas, e o molho de iogurte acrescenta proteína.','Oven-baked with a little oil they have far less fat than fried, and the yoghurt dip adds protein.'],
   v:[{pt:'Batata-doce assada em palitos com molho de iogurte',en:'Baked sweet potato wedges with yoghurt dip',how:['Cortar em palitos, regar com o azeite e as ervas e assar a 220 ºC durante 25 minutos, virando a meio. Servir com o iogurte.','Cut into wedges, toss with the oil and herbs and roast at 220 ºC for 25 minutes, turning halfway. Serve with the yoghurt.'],i:[['sweetpotato',220,'c'],['oliveoil',6],['greek',90,'p'],['herbs',5]]},
      {pt:'Batata-doce assada em palitos com húmus',en:'Baked sweet potato wedges with hummus',how:['Cortar em palitos, regar com o azeite e as ervas e assar a 220 ºC durante 25 minutos. Servir com o húmus.','Cut into wedges, toss with the oil and herbs and roast at 220 ºC for 25 minutes. Serve with the hummus.'],i:[['sweetpotato',220,'c'],['oliveoil',6],['hummus',70,'p'],['herbs',5]]}]},
  {id:'nuggets',re:/nuggets?|frango frito|fried chicken|panado|panados|crispy chicken/,pt:'Frango panado ou nuggets',en:'Fried chicken or nuggets',share:.28,
   why:['A crosta de aveia vai ao forno em vez de fritura em óleo: fica estaladiço com muito menos gordura.','The oat crust is baked instead of deep-fried: still crispy with far less fat.'],
   v:[{pt:'Nuggets de frango no forno com crosta de aveia',en:'Oven-baked chicken nuggets with oat crust',how:['Passar o frango em tiras pelo ovo e pela aveia triturada e assar a 200 ºC durante 15 minutos. Servir com salada e arroz.','Dip chicken strips in egg and ground oats and bake at 200 ºC for 15 minutes. Serve with salad and rice.'],i:[['chicken',150,'p'],['oats',25],['egg',55],['salad',90],['rice',110,'c']]},
      {pt:'Nuggets de tofu no forno com crosta de aveia',en:'Oven-baked tofu nuggets with oat crust',how:['Cortar o tofu em cubos, passar pela aveia triturada e assar a 200 ºC durante 20 minutos. Servir com salada e arroz.','Cube the tofu, coat in ground oats and bake at 200 ºC for 20 minutes. Serve with salad and rice.'],i:[['tofu',170,'p'],['oats',30],['salad',90],['rice',110,'c']]},
      {pt:'Nuggets de grão-de-bico no forno',en:'Oven-baked chickpea nuggets',how:['Esmagar o grão com a aveia e as ervas, formar nuggets e assar a 200 ºC durante 20 minutos. Servir com salada e arroz.','Mash the chickpeas with the oats and herbs, shape into nuggets and bake at 200 ºC for 20 minutes. Serve with salad and rice.'],i:[['chickpeas',200,'p'],['oats',30],['salad',90],['rice',100,'c'],['herbs',3]]}]},
  {id:'icecream',re:/gelado|sorvete|ice.?cream|gelato/,pt:'Gelado',en:'Ice cream',share:.11,
   why:['A banana congelada dá a textura cremosa, com pouco açúcar adicionado e proteína na mesma.','Frozen banana gives the creamy texture, with little added sugar and protein all the same.'],
   v:[{pt:'Gelado de banana, iogurte e cacau',en:'Banana, yoghurt and cocoa ice cream',how:['Triturar a banana congelada com o iogurte e o cacau e comer logo, ou congelar 30 minutos.','Blend the frozen banana with the yoghurt and cocoa and eat right away, or freeze for 30 minutes.'],i:[['banana',180,'c'],['greek',130,'p'],['cocoa',6],['berries',60]]},
      {pt:'Gelado de banana, frutos vermelhos e proteína',en:'Banana, berry and protein ice cream',how:['Triturar a banana congelada com os frutos vermelhos e a proteína e comer logo.','Blend the frozen banana with the berries and protein powder and eat right away.'],i:[['banana',180,'c'],['berries',90],['peaprotein',22,'p'],['cocoa',5]]}]},
  {id:'cake',re:/\bbolo\b|bolos|\bcake\b|brownie|bolo de chocolate|muffin|cupcake/,pt:'Bolo',en:'Cake',share:.13,
   why:['Aveia e banana adoçam e dão fibra; o ovo ou a proteína dão saciedade. Sem manteiga nem açúcar refinado em excesso.','Oats and banana sweeten and add fibre; the egg or protein add fullness. No butter and no excess refined sugar.'],
   v:[{pt:'Bolo de caneca de aveia, banana e cacau',en:'Oat, banana and cocoa mug cake',how:['Esmagar a banana, misturar com a aveia, o ovo e o cacau e levar ao micro-ondas 2 minutos numa caneca.','Mash the banana, mix with the oats, egg and cocoa and microwave in a mug for 2 minutes.'],i:[['oats',40,'c'],['banana',100],['egg',55,'p'],['cocoa',6]]},
      {pt:'Bolo de caneca vegano de aveia e banana',en:'Vegan oat and banana mug cake',how:['Esmagar a banana, misturar com a aveia, a bebida de ervilha, a proteína e o cacau e levar ao micro-ondas 2 minutos.','Mash the banana, mix with oats, pea drink, protein and cocoa and microwave for 2 minutes.'],i:[['oats',40,'c'],['banana',120],['peaprotein',20,'p'],['cocoa',6],['peadrink',60]]}]},
  {id:'cookies',re:/bolacha|bolachas|biscoito|biscoitos|cookie|cookies|\bwafer/,pt:'Bolachas',en:'Biscuits',share:.1,
   why:['Cookies de aveia e banana: açúcar vem da fruta, com fibra e um pouco de proteína.','Oat and banana cookies: the sugar comes from fruit, with fibre and some protein.'],
   v:[{pt:'Cookies de aveia e banana com pepitas de chocolate negro',en:'Oat and banana cookies with dark chocolate chips',how:['Esmagar a banana, misturar com a aveia, o ovo e o chocolate picado, formar bolinhas e assar a 180 ºC durante 12 minutos.','Mash the banana, mix with oats, egg and chopped chocolate, shape into balls and bake at 180 ºC for 12 minutes.'],i:[['oats',30,'c'],['egg',55,'p'],['honey',8],['darkchoc',8],['cinnamon',2]]},
      {pt:'Cookies veganos de aveia e banana',en:'Vegan oat and banana cookies',how:['Esmagar a banana, misturar com a aveia, a proteína e o chocolate picado e assar a 180 ºC durante 12 minutos.','Mash the banana, mix with oats, protein and chopped chocolate and bake at 180 ºC for 12 minutes.'],i:[['oats',25,'c'],['banana',60,'c'],['darkchoc',8],['peaprotein',12,'p']]}]},
  {id:'pastel',re:/pastel de nata|pasteis de nata|natas\b|pastelaria|pastel\b/,pt:'Pastel de nata',en:'Custard tart',share:.1,
   why:['Creme de iogurte e ovo com canela dá o sabor sem a massa folhada e o açúcar: mais proteína e menos gordura.','A yoghurt and egg cream with cinnamon gives the flavour without puff pastry and sugar: more protein and less fat.'],
   v:[{pt:'Creme de pastel de nata de iogurte, com canela',en:'Yoghurt custard tart cream with cinnamon',how:['Misturar o iogurte, o ovo e o mel, levar ao forno 15 minutos a 180 ºC e polvilhar com canela. Servir sobre a aveia tostada.','Mix the yoghurt, egg and honey, bake 15 minutes at 180 ºC and dust with cinnamon. Serve over toasted oats.'],i:[['greek',160,'p'],['egg',55],['honey',8],['cinnamon',2],['oats',25,'c']]},
      {pt:'Taça de iogurte e canela com fruta',en:'Cinnamon yoghurt bowl with fruit',how:['Misturar o iogurte com a canela e servir com a fruta.','Stir cinnamon into the yoghurt and serve with fruit.'],i:[['greek',200,'p'],['cinnamon',2],['banana',110,'c']]}]},
  {id:'ricepudding',re:/arroz doce|rice pudding/,pt:'Arroz doce',en:'Rice pudding',share:.14,
   why:['Menos açúcar e gema, com canela e leite magro: continua cremoso e dá proteína.','Less sugar and egg yolk, with cinnamon and skimmed milk: still creamy and with some protein.'],
   v:[{pt:'Arroz doce leve com canela',en:'Light rice pudding with cinnamon',how:['Cozer o arroz no leite em lume brando até ficar cremoso, juntar o mel e polvilhar com canela. Misturar a proteína fora do lume.','Cook the rice in the milk over low heat until creamy, add the honey and dust with cinnamon. Stir in the protein off the heat.'],i:[['rice',120,'c'],['milk',200],['cinnamon',2],['honey',8],['whey',15,'p']]},
      {pt:'Arroz doce vegano com banana',en:'Vegan rice pudding with banana',how:['Cozer o arroz na bebida de ervilha, juntar a banana esmagada e a canela e misturar a proteína fora do lume.','Cook the rice in the pea drink, add mashed banana and cinnamon and stir in the protein off the heat.'],i:[['rice',120,'c'],['peadrink',200],['cinnamon',2],['banana',60],['peaprotein',15,'p']]}]},
  {id:'mousse',re:/mousse|pudim|pudding|sobremesa|dessert|sweet tooth|\bdoce\b|doces\b/,pt:'Sobremesa doce',en:'Sweet dessert',share:.1,
   why:['Mousse de iogurte e cacau: cremosa, com muita proteína e pouco açúcar.','Yoghurt and cocoa mousse: creamy, high in protein and low in sugar.'],
   v:[{pt:'Mousse de chocolate de iogurte grego',en:'Greek yoghurt chocolate mousse',how:['Misturar bem o iogurte com o cacau e o mel e deixar 30 minutos no frigorífico. Servir com os frutos vermelhos.','Whisk the yoghurt with the cocoa and honey and chill for 30 minutes. Serve with berries.'],i:[['greek',200,'p'],['cocoa',8],['honey',8],['berries',100,'c']]},
      {pt:'Mousse de chocolate vegana de banana',en:'Vegan banana chocolate mousse',how:['Triturar a banana com o cacau, a proteína e a bebida de ervilha e deixar no frigorífico 30 minutos.','Blend the banana with cocoa, protein and pea drink and chill for 30 minutes.'],i:[['banana',150,'c'],['cocoa',8],['peaprotein',22,'p'],['peadrink',80]]}]},
  {id:'pancakes',re:/panqueca|panquecas|waffle|waffles|pancake|pancakes|crepe|crepes/,pt:'Panquecas ou waffles',en:'Pancakes or waffles',share:.24,
   why:['Aveia, banana e ovo em vez de farinha branca e açúcar: mais fibra, mais proteína e energia por mais tempo.','Oats, banana and egg instead of white flour and sugar: more fibre, more protein and longer-lasting energy.'],
   v:[{ref:'Oat and banana pancakes'},
      {pt:'Panquecas veganas de aveia e banana',en:'Vegan oat and banana pancakes',how:['Triturar a aveia, a banana, a proteína e a bebida de ervilha e dourar numa frigideira antiaderente.','Blend the oats, banana, protein and pea drink and cook in a non-stick pan.'],i:[['oats',55,'c'],['banana',120],['peaprotein',25,'p'],['peadrink',100]]}]},
  {id:'croissant',re:/donut|donuts|croissant|bola de berlim|berlim|pao com chouricas?|folhado|salgado|salgados/,pt:'Pastelaria e folhados',en:'Pastries',share:.16,
   why:['Torrada com queijo fresco, banana e canela mata a vontade de algo doce e macio, com menos gordura e mais proteína.','Toast with fresh cheese, banana and cinnamon satisfies the craving for something sweet and soft, with less fat and more protein.'],
   v:[{pt:'Torrada com queijo fresco, banana e canela',en:'Toast with fresh cheese, banana and cinnamon',how:['Tostar o pão, barrar com o queijo fresco e cobrir com a banana às rodelas e a canela.','Toast the bread, spread with fresh cheese and top with sliced banana and cinnamon.'],i:[['bread',60,'c'],['cottage',90,'p'],['banana',100],['cinnamon',2],['honey',6]]},
      {pt:'Torrada com húmus, banana e canela',en:'Toast with hummus, banana and cinnamon',how:['Tostar o pão, barrar com o húmus e cobrir com a banana e a canela.','Toast the bread, spread with hummus and top with banana and cinnamon.'],i:[['bread',60,'c'],['hummus',70,'p'],['banana',100],['cinnamon',2]]}]},
  {id:'kebab',re:/kebab|shawarma|doner|durum|dürüm/,pt:'Kebab',en:'Kebab',share:.32,
   why:['Frango grelhado numa tortilha integral com molho de iogurte, em vez de carne gorda e molhos pesados.','Grilled chicken in a wholemeal wrap with a yoghurt sauce instead of fatty meat and heavy sauces.'],
   v:[{pt:'Wrap de frango estilo kebab com molho de iogurte',en:'Kebab-style chicken wrap with yoghurt sauce',how:['Grelhar o frango com especiarias, encher a tortilha com a salada e os legumes e regar com o iogurte.','Grill the chicken with spices, fill the wrap with salad and vegetables and drizzle with the yoghurt.'],i:[['wrap',100,'c'],['chicken',130,'p'],['salad',80],['vegmix',50],['greek',50]]},
      {pt:'Wrap de grão e húmus estilo kebab',en:'Kebab-style chickpea and hummus wrap',how:['Saltear o grão com especiarias, encher a tortilha com a salada e o húmus.','Fry the chickpeas with spices, fill the wrap with salad and hummus.'],i:[['wrap',100,'c'],['chickpeas',130,'p'],['salad',80],['vegmix',50],['hummus',40]]}]},
  {id:'sushi',re:/sushi|sashimi|temaki|poke/,pt:'Sushi',en:'Sushi',share:.3,
   why:['Uma tigela com os mesmos ingredientes dá-te proteína e gorduras boas, sem molhos açucarados nem tempura.','A bowl with the same ingredients gives you protein and good fats, without sugary sauces or tempura.'],
   v:[{pt:'Bowl de arroz com salmão e abacate',en:'Rice bowl with salmon and avocado',how:['Montar o arroz com o salmão (cru em lascas ou grelhado), o abacate e os legumes e temperar com limão.','Build the rice bowl with salmon (raw flakes or grilled), avocado and vegetables and dress with lemon.'],i:[['rice',150,'c'],['salmon',110,'p'],['avocado',50],['carrot',80],['herbs',3]]},
      {pt:'Bowl de arroz com edamame e abacate',en:'Rice bowl with edamame and avocado',how:['Montar o arroz com o edamame, o abacate e os legumes e temperar com limão.','Build the rice bowl with edamame, avocado and vegetables and dress with lemon.'],i:[['rice',150,'c'],['edamame',130,'p'],['avocado',50],['carrot',80],['herbs',3]]}]},
  {id:'tacos',re:/taco|tacos|burrito|burritos|quesadilla|fajita|nachos?|mexican|mexicana/,pt:'Tacos ou burritos',en:'Tacos or burritos',share:.32,
   why:['Tortilha integral, carne ou feijão em vez de queijo derretido e molhos: mais fibra e proteína por refeição.','Wholemeal tortilla, meat or beans instead of melted cheese and sauces: more fibre and protein per meal.'],
   v:[{pt:'Burrito de frango e feijão',en:'Chicken and bean burrito',how:['Saltear o frango em tiras com especiarias, juntar o feijão e o tomate e enrolar na tortilha com a salada e o abacate.','Fry the chicken strips with spices, add the beans and tomato and roll in the tortilla with salad and avocado.'],i:[['wrap',100,'c'],['chicken',120,'p'],['beans',70],['tomato',70],['salad',50],['avocado',30]]},
      {pt:'Burrito vegano de feijão',en:'Vegan bean burrito',how:['Aquecer o feijão com especiarias e tomate e enrolar na tortilha com a salada e o abacate.','Heat the beans with spices and tomato and roll in the tortilla with salad and avocado.'],i:[['wrap',100,'c'],['beans',200,'p'],['tomato',70],['salad',50],['avocado',30]]}]},
  {id:'cheesecake',re:/cheesecake|tarte de queijo/,pt:'Cheesecake',en:'Cheesecake',share:.13,
   why:['Iogurte e queijo fresco magro no lugar do queijo-creme e da manteiga: a mesma cremosidade, com muito mais proteína.','Yoghurt and low-fat quark instead of cream cheese and butter: the same creaminess, with far more protein.'],
   v:[{pt:'Cheesecake de iogurte com base de aveia e frutos vermelhos',en:'Yoghurt cheesecake with oat base and berries',how:['Misturar a aveia com um pouco de água para a base, cobrir com o iogurte e o queijo fresco batidos e juntar os frutos vermelhos.','Press the oats with a little water for the base, top with whisked yoghurt and quark and add the berries.'],i:[['oats',30,'c'],['greek',120,'p'],['cottage',80],['berries',100],['honey',6]]},
      {pt:'Taça de banana, frutos vermelhos e proteína',en:'Banana, berries and protein bowl',how:['Esmagar a banana na taça, juntar a proteína misturada com água e cobrir com os frutos vermelhos.','Mash the banana in a bowl, add the protein mixed with water and top with the berries.'],i:[['banana',130,'c'],['peaprotein',25,'p'],['berries',100],['oats',20]]}]},
  {id:'hotdog',re:/hot.?dog|cachorro|salsicha|salsichas|sausage/,pt:'Cachorro ou salsichas',en:'Hot dog',share:.26,
   why:['Peito de frango grelhado no pão integral com salada: evita as salsichas processadas, ricas em sal e gordura.','Grilled chicken breast in a wholemeal bun with salad: avoids processed sausages, high in salt and fat.'],
   v:[{pt:'Cachorro de frango grelhado com salada',en:'Grilled chicken hot dog with salad',how:['Grelhar o frango em tiras compridas, colocar no pão com a salada e um fio de molho de tomate.','Grill the chicken in long strips, place in the bun with salad and a little tomato sauce.'],i:[['bun',70,'c'],['chicken',120,'p'],['salad',80],['tomatosauce',40]]},
      {pt:'Cachorro de tofu grelhado com salada',en:'Grilled tofu hot dog with salad',how:['Grelhar o tofu em tiras, colocar no pão com a salada e o molho de tomate.','Grill the tofu in strips, place in the bun with salad and tomato sauce.'],i:[['bun',70,'c'],['tofu',150,'p'],['salad',80],['tomatosauce',40]]}]},
  {id:'carbonara',re:/carbonara|massa cremosa|massa com natas|esparguete|spaghetti|macarronada|mac and cheese|mac.?n.?cheese/,pt:'Massa cremosa',en:'Creamy pasta',share:.32,
   why:['Ovo e iogurte dão a cremosidade sem natas nem muito bacon: menos gordura saturada e mais proteína.','Egg and yoghurt give the creaminess without cream or lots of bacon: less saturated fat and more protein.'],
   v:[{pt:'Massa à carbonara leve',en:'Lighter pasta carbonara',how:['Cozer a massa e envolver fora do lume com o ovo, o iogurte e o fiambre salteado. Pimenta e um pouco de queijo a gosto.','Cook the pasta and toss off the heat with the egg, yoghurt and fried ham. Pepper and a little cheese to taste.'],i:[['pasta',150,'c'],['egg',110],['ham',70,'p'],['greek',40],['cheese',15]]},
      {pt:'Massa cremosa de tofu e cogumelos',en:'Creamy tofu and mushroom pasta',how:['Saltear os cogumelos, triturar o tofu com um pouco de água e alho para fazer o molho e envolver na massa.','Fry the mushrooms, blend the tofu with a little water and garlic for the sauce and toss with the pasta.'],i:[['pasta',150,'c'],['tofu',150,'p'],['mushroom',90],['herbs',4],['oliveoil',5]]}]},
  {id:'milkshake',re:/milk.?shake|batido|smoothie|frappe|\bshake\b/,pt:'Batido ou milkshake',en:'Milkshake',share:.14,
   why:['Banana, leite e cacau com proteína em vez de gelado e xarope: cremoso, mas com menos açúcar e mais saciedade.','Banana, milk and cocoa with protein instead of ice cream and syrup: creamy, but with less sugar and more fullness.'],
   v:[{pt:'Batido de banana, cacau e proteína',en:'Banana, cocoa and protein shake',how:['Triturar tudo com gelo e beber logo.','Blend everything with ice and drink right away.'],i:[['banana',130,'c'],['milk',250],['whey',22,'p'],['cocoa',6]]},
      {pt:'Batido vegano de banana, cacau e proteína',en:'Vegan banana, cocoa and protein shake',how:['Triturar tudo com gelo e beber logo.','Blend everything with ice and drink right away.'],i:[['banana',130,'c'],['peadrink',250],['peaprotein',25,'p'],['cocoa',6]]}]},
  {id:'sandwich',re:/bifana|prego|sandes|sandwich|tosta|torrada|pao com|baguete|baguette|\bsub\b/,pt:'Bifana, prego ou sandes',en:'Sandwiches',share:.3,
   why:['Pão integral, carne magra grelhada e salada: o mesmo tipo de refeição, com menos gordura e mais fibra.','Wholemeal bread, grilled lean meat and salad: the same kind of meal with less fat and more fibre.'],
   v:[{pt:'Sandes de febras grelhadas com salada',en:'Grilled pork loin sandwich with salad',how:['Grelhar as febras com alho e limão e montar no pão com a salada e o tomate.','Grill the pork with garlic and lemon and build in the bread with salad and tomato.'],i:[['bread',90,'c'],['pork',120,'p'],['salad',70],['tomato',60]]},
      {pt:'Sandes de tofu grelhado com salada',en:'Grilled tofu sandwich with salad',how:['Grelhar o tofu com alho e limão e montar no pão com a salada e o tomate.','Grill the tofu with garlic and lemon and build in the bread with salad and tomato.'],i:[['bread',90,'c'],['tofu',150,'p'],['salad',70],['tomato',60]]}]},
  {id:'stew',re:/feijoada|cozido|arroz de pato|arroz de|rojoes|dobrada|carne de porco a alentejana|stew/,pt:'Pratos de panela tradicionais',en:'Traditional stews',share:.34,
   why:['Carnes magras, mais legumes e leguminosas e menos enchidos e gordura: o conforto do prato tradicional, mais equilibrado.','Lean meats, more vegetables and pulses and fewer cured sausages and less fat: the comfort of the traditional dish, more balanced.'],
   v:[{pt:'Feijoada leve de frango e legumes',en:'Light chicken and vegetable bean stew',how:['Refogar os legumes, juntar o frango em cubos, o feijão e o molho de tomate e deixar apurar 20 minutos. Servir com o arroz.','Fry the vegetables, add the diced chicken, beans and tomato sauce and simmer for 20 minutes. Serve with the rice.'],i:[['chicken',130,'p'],['beans',150],['tomatosauce',100],['vegmix',80],['rice',110,'c']]},
      {pt:'Feijoada vegetariana de feijão e legumes',en:'Vegetarian bean and vegetable stew',how:['Refogar os legumes, juntar o feijão e o molho de tomate e deixar apurar 20 minutos. Servir com o arroz.','Fry the vegetables, add the beans and tomato sauce and simmer for 20 minutes. Serve with the rice.'],i:[['beans',220,'p'],['tomatosauce',100],['vegmix',90],['rice',110,'c']]}]},
  {id:'chocolate',re:/chocolate|bombom|bombons|nutella|\bcacau\b/,pt:'Chocolate',en:'Chocolate',share:.1,
   why:['O chocolate negro tem menos açúcar e mais cacau; com fruta e iogurte fica uma sobremesa mais saciante.','Dark chocolate has less sugar and more cocoa; with fruit and yoghurt it is a more filling dessert.'],
   v:[{pt:'Chocolate negro com morangos e iogurte',en:'Dark chocolate with strawberries and yoghurt',how:['Derreter o chocolate no micro-ondas, mergulhar os morangos e servir com o iogurte.','Melt the chocolate in the microwave, dip the strawberries and serve with the yoghurt.'],i:[['darkchoc',20],['berries',160,'c'],['greek',120,'p']]},
      {pt:'Chocolate negro com fruta e proteína',en:'Dark chocolate with fruit and protein',how:['Derreter o chocolate e misturar a proteína numa taça de fruta.','Melt the chocolate and have it with a bowl of fruit and protein.'],i:[['darkchoc',20],['berries',160,'c'],['peaprotein',18,'p']]}]},
];

const AL_GOAL_TIP={
  lose:['Para perder peso, come devagar e junta uma sopa ou uma salada antes: ajuda a ficares saciado com menos calorias.','To lose weight, eat slowly and start with a soup or salad: it helps you feel full on fewer calories.'],
  gain:['Para ganhar massa, podes acrescentar uma fatia de pão ou um fruto à refeição se ainda tiveres fome.','To build muscle, you can add a slice of bread or a piece of fruit if you are still hungry.'],
  strength:['Para a força, come esta refeição 2 a 3 horas antes do treino ou logo depois.','For strength, have this meal 2 to 3 hours before training or soon after.'],
  endurance:['Para a resistência, os hidratos desta refeição são ótimos antes de treinos longos.','For endurance, the carbs in this meal are great before long sessions.'],
  tone:['Para tonificar, a proteína desta refeição ajuda a manter o músculo enquanto perdes gordura.','To tone up, the protein in this meal helps keep muscle while you lose fat.'],
  health:['Uma refeição que te apetece não estraga nada: o que conta é a semana toda.','A meal you crave ruins nothing: what counts is the whole week.'],
};

/* Acompanhamentos que completam as calorias de uma refeição quando a versão sozinha fica abaixo da meta. */
const AL_SIDES={main:[['sweetpotato',150],['banana',100]],sweet:[['banana',100],['apple',150]]};
/* Quantidades certas para a refeição: se a receita passa das calorias, reduz o que é fixo; se fica abaixo, acrescenta
   acompanhamentos (batata-doce assada, fruta). Devolve a receita ajustada, as porções e os acompanhamentos usados. */
function alFit(recipe,kcal,protein,names,banned,r,share){
  let rec=recipe,p=mpPortion(rec,kcal,protein);
  if(p.kcal>kcal*1.12){
    const f=Math.max(0.35,kcal/p.kcal);
    rec={...recipe,i:recipe.i.map(([k,g,role])=>[k,role?g:Math.max(1,g*f),role])};
    p=mpPortion(rec,kcal,protein);
  }
  const sides=[];
  for(const [key,grams] of AL_SIDES[share>=.25?'main':'sweet']){
    if(p.kcal>=kcal*0.9||sides.length>=2)break;
    if(!mpFoodName(key,r,banned)||rec.i.some(([k])=>k===key))continue;
    rec={...rec,i:[...rec.i,[key,grams,'c']]};
    p=mpPortion(rec,kcal,protein);sides.push(key);
  }
  return {rec,p,sides};
}

/* A versão saudável de uma vontade, com as quantidades certas para o plano do cliente. */
function alCravingReply(c,start=0){
  const t=alTarget(),banned=mpBanned(t.r),n=c.v.length;
  for(let k=0;k<n;k++){
    const idx=(start+k)%n,v=c.v[idx],recipe=v.ref?MP_RECIPES.find(x=>x.en===v.ref):v;
    if(!recipe)continue;
    const names=recipe.i.map(([key])=>mpFoodName(key,t.r,banned));
    if(names.some(x=>!x))continue;
    const kcal=t.met.kcal*c.share,protein=t.met.protein*c.share,fit=alFit(recipe,kcal,protein,names,banned,t.r,c.share),p=fit.p;
    const how=(v.ref?recipe.how:v.how),title=v.ref?alL(recipe.pt,recipe.en):alL(v.pt,v.en);
    const share=Math.round(p.kcal/t.met.kcal*100);
    const allNames=fit.rec.i.map(([key])=>mpFoodName(key,t.r,banned));
    const ingredients=p.items.map((it,i)=>`- ${alL(allNames[i][0],allNames[i][1])} — ${mpAmountText(it)}${fit.sides.includes(it.key)?alL(' (acompanhamento, para chegares às tuas calorias)',' (side, to reach your calories)'):''}`).join('\n');
    const text=[
      `**${alL(c.pt,c.en)}, ${alL('versão saudável','healthy version')}:** ${title}`,
      alL(`Cabe nas tuas metas: **≈ ${p.kcal} kcal** e **${p.protein} g de proteína** (cerca de ${share}% do teu dia), com ${p.carbs} g de hidratos e ${p.fat} g de gordura.`,`It fits your goals: **≈ ${p.kcal} kcal** and **${p.protein} g of protein** (about ${share}% of your day), with ${p.carbs} g of carbs and ${p.fat} g of fat.`),
      `**${alL('Ingredientes','Ingredients')}**\n\n${ingredients}`,
      `**${alL('Como fazer','How to make it')}**\n\n${alL(how[0],how[1])}`,
      `**${alL('Porque é melhor','Why it is better')}:** ${alL(c.why[0],c.why[1])}`,
      alL(...(AL_GOAL_TIP[t.r.goal]||AL_GOAL_TIP.health)),
      t.has?'':alL('Ainda não tens o My Plan, por isso usei metas médias (2000 kcal e 110 g de proteína por dia). Cria o teu plano e eu ajusto tudo às tuas metas.','You do not have a My Plan yet, so I used average targets (2000 kcal and 110 g of protein a day). Create your plan and I will fit everything to your goals.'),
    ].filter(Boolean).join('\n\n');
    const actions=[{label:alL('Outra versão','Another version'),act:'say:'+alL('Outra versão, por favor','Another version, please')}];
    if(!t.has)actions.push({label:alL('Criar o meu My Plan','Create my My Plan'),act:'go:my_plan'});
    return {reply:text,actions,craving:{id:c.id,variant:idx}};
  }
  const diet=[...(t.r.diet||[]).map(d=>mpLab('diet',d)),...(t.r.allergies||[]).map(a=>mpLab('allergy',a))].join(', ');
  return {reply:alL(`Não encontrei uma versão de ${c.pt.toLowerCase()} que respeite a tua alimentação${diet?' ('+diet+')':''}. Diz-me o que gostavas de comer de outra forma, ou vê as refeições do teu My Plan, que já respeitam tudo isso.`,`I could not find a version of ${c.en.toLowerCase()} that fits your diet${diet?' ('+diet+')':''}. Tell me what else you fancy, or check the meals in your My Plan, which already respect all that.`),
    actions:[{label:alL('Ver o meu My Plan','Open my My Plan'),act:'go:my_plan'}]};
}
function alFindCraving(text){return AL_CRAVINGS.find(c=>c.re.test(text))||null;}

/* ---------- 2) Melhorar o plano de treino ---------- */
const AL_MUSCLE={legs:['pernas e glúteos','legs and glutes','legs'],chest:['peito','chest','chest'],back:['costas','back','back'],shoulders:['ombros','shoulders','shoulders'],arms:['braços','arms','arms'],core:['abdominais','core','abs']};
const AL_MIN_SETS={legs:10,chest:10,back:10,shoulders:6,arms:6,core:6};

function alVolume(plan){
  const total={};
  for(const d of plan.training)for(const x of d.items)if(x.muscle)total[x.muscle]=(total[x.muscle]||0)+(x.setCount||0);
  return total;
}
function alSnapshot(saved){return {tweaks:saved.tweaks?JSON.parse(JSON.stringify(saved.tweaks)):null,where:saved.where?JSON.parse(JSON.stringify(saved.where)):null};}
function alSummary(plan,saved){
  const r=plan.r;
  return alL(`${r.days} treinos por semana, cerca de ${r.minutes} min, ${mpLab('place',r.place).toLowerCase()}, nível ${mpLab('level',r.level).toLowerCase()}${r.focus.length?', foco em '+r.focus.map(f=>mpLab('focus',f)).join(', '):''}`,
    `${r.days} workouts a week, about ${r.minutes} min, ${mpLab('place',r.place).toLowerCase()}, ${mpLab('level',r.level).toLowerCase()} level${r.focus.length?', focus on '+r.focus.map(f=>mpLab('focus',f)).join(', '):''}`);
}

/* O que o assistente sugere para melhorar o plano, com botões que aplicam cada ajuste. */
function alReview(){
  const cur=alPlan();
  if(!cur)return {reply:alL('Ainda não tens um plano de treino. Cria o teu My Plan (leva 1 minuto: local, objetivo e dados) e eu ajudo-te a melhorá-lo, em casa ou no ginásio.','You do not have a training plan yet. Create your My Plan (it takes a minute: place, goal and details) and I will help you improve it, at home or at the gym.'),
    actions:[{label:alL('Criar o meu My Plan','Create my My Plan'),act:'go:my_plan'}]};
  const {plan}=cur,r=plan.r,vol=alVolume(plan),lines=[],actions=[];
  const grow=['gain','strength','tone'].includes(r.goal);
  lines.push(alL(`**O teu plano agora:** ${alSummary(plan)}.`,`**Your plan right now:** ${alSummary(plan)}.`));
  const low=Object.keys(AL_MIN_SETS).filter(k=>(vol[k]||0)<AL_MIN_SETS[k]);
  const volumeText=Object.keys(AL_MUSCLE).filter(k=>vol[k]).map(k=>`${alL(AL_MUSCLE[k][0],AL_MUSCLE[k][1])} ${vol[k]}`).join(' · ');
  if(volumeText)lines.push(alL(`Séries por semana: ${volumeText}.`,`Sets per week: ${volumeText}.`));
  const ideas=[];
  if(grow&&low.length){
    const k=low[0];
    ideas.push(alL(`**Mais volume em ${AL_MUSCLE[k][0]}:** tens ${vol[k]||0} séries por semana e para crescer o ideal são pelo menos ${AL_MIN_SETS[k]}.`,`**More volume for ${AL_MUSCLE[k][1]}:** you have ${vol[k]||0} sets a week and for growth at least ${AL_MIN_SETS[k]} is ideal.`));
    actions.push({label:alL(`Foco em ${AL_MUSCLE[k][0]}`,`Focus on ${AL_MUSCLE[k][1]}`),act:'focus:'+AL_MUSCLE[k][2]});
  }
  if((r.goal==='gain'||r.goal==='strength')&&r.days<4&&r.level!=='beginner'){
    ideas.push(alL(`**Mais um dia de treino:** com ${r.days} dias é difícil juntar volume suficiente; 4 dias dão-te mais espaço para progredir.`,`**One more training day:** with ${r.days} days it is hard to get enough volume; 4 days give you more room to progress.`));
    actions.push({label:alL('Mais 1 dia de treino','One more training day'),act:'d+1'});
  }else if(r.days<3){
    ideas.push(alL(`**Mais um dia de treino:** a OMS recomenda força em pelo menos 2 dias por semana e 3 dias dão uma boa base.`,`**One more training day:** the WHO recommends strength work on at least 2 days a week and 3 days make a solid base.`));
    actions.push({label:alL('Mais 1 dia de treino','One more training day'),act:'d+1'});
  }
  if(r.level==='beginner'&&r.days>4){
    ideas.push(alL(`**Menos dias para começar:** com ${r.days} dias, o corpo pode não recuperar. 3 a 4 dias são ótimos para quem está a começar.`,`**Fewer days to start:** with ${r.days} days your body may not recover. 3 to 4 days are great when you are starting out.`));
    actions.push({label:alL('Menos 1 dia de treino','One day fewer'),act:'d-1'});
  }
  if(r.minutes>75){
    ideas.push(alL(`**Treinos mais curtos:** ${r.minutes} minutos é muito; 45 a 60 minutos bem feitos rendem mais e são mais fáceis de manter.`,`**Shorter sessions:** ${r.minutes} minutes is a lot; 45 to 60 well-done minutes work better and are easier to keep up.`));
    actions.push({label:alL('Treinos de 60 min','60-minute sessions'),act:'min:60'});
  }else if(r.minutes<30&&grow){
    ideas.push(alL(`**Um pouco mais de tempo:** ${r.minutes} minutos chegam para manter, mas para ganhar músculo ajuda ter 40 a 45 minutos.`,`**A bit more time:** ${r.minutes} minutes is enough to maintain, but to build muscle 40 to 45 minutes helps.`));
    actions.push({label:alL('Treinos de 45 min','45-minute sessions'),act:'min:45'});
  }
  if(r.goal==='lose'||r.goal==='tone')ideas.push(alL('**Passos e cardio leve:** além da força, caminhar todos os dias ajuda a perder gordura sem cansar o músculo. O teu plano já tem as metas de atividade.','**Steps and light cardio:** besides strength work, walking every day helps lose fat without taxing the muscle. Your plan already has activity targets.'));
  ideas.push(alL('**Progressão:** quando fizeres todas as repetições com boa técnica e ainda sobrar força, sobe um pouco a carga na semana seguinte. O teu plano tem 8 semanas de progressão.','**Progression:** when you can do all reps with good form and still have strength left, add a little load the next week. Your plan has 8 weeks of progression.'));
  if(!actions.some(a=>a.act.startsWith('focus:'))){
    const weakest=Object.keys(AL_MIN_SETS).filter(k=>k!=='core').sort((a,b)=>(vol[a]||0)-(vol[b]||0))[0];
    const k=(r.goal==='tone'||r.goal==='lose')?'legs':weakest;
    actions.push({label:alL(`Foco em ${(r.goal==='tone'||r.goal==='lose')?'glúteos':AL_MUSCLE[k][0]}`,`Focus on ${(r.goal==='tone'||r.goal==='lose')?'glutes':AL_MUSCLE[k][1]}`),act:'focus:'+((r.goal==='tone'||r.goal==='lose')?'glutes':AL_MUSCLE[k][2])});
  }
  if(r.days<5&&!actions.some(a=>a.act==='d+1'))actions.push({label:alL('Mais 1 dia de treino','One more training day'),act:'d+1'});
  if(r.place==='gym'){
    actions.push({label:alL('Passar para treino em casa','Switch to home training'),act:'place:home'});
  }else{
    actions.push({label:alL('Passar para o ginásio','Switch to the gym'),act:'place:gym'});
  }
  if(r.level!=='advanced'&&r.days>=3)actions.push({label:alL('Treino mais exigente','Make it harder'),act:'lvl+1'});
  lines.push(alL('**O que eu mudava:**','**What I would change:**')+'\n\n'+ideas.map(i=>'- '+i).join('\n'));
  lines.push(alL('Carrega num botão e eu ajusto o teu My Plan. Podes desfazer a seguir.','Tap a button and I will adjust your My Plan. You can undo it afterwards.'));
  return {reply:lines.join('\n\n'),actions:actions.slice(0,5)};
}

const alWantsReview=t=>/(melhor(a|ar|e|as|ando)\b|ajust|otimiz|\brev(e|er|isa)\b|analis|avali|actualiz|atualiz|aperfeico|improve|review|optimi[sz]e|upgrade|tweak|adjust|\bfix\b).*(plano|treino|exercicio|rotina|plan|workout|training|routine|programme|program)|(plano|treino|rotina|plan|workout|routine).*(melhor(a|ar|e)\b|ajust|otimiz|improve|review|\bbetter\b)|o que (devo|posso|deveria) mudar|what should i change/.test(t);
/* Pedidos concretos ("quero 4 dias", "foco em glúteos", "treinos de 30 minutos", "passa para casa") aplicam-se logo. */
const alTalksTraining=t=>/treino|treinar|treinos|workout|training|\btrain\b|exercic|ginasio|\bgym\b|musculacao|foco\b|focus|minutos de|minute sessions|series\b|(passa|passar|muda|mudar|switch|change)\b.*\b(casa|ginasio|home|gym)\b|(mais|menos) (um )?dia|one more day|one day fewer|extra day|mais (dificil|facil|pesad|leve|exigent)|harder|easier/.test(t);
function alPlanRequest(text,profile){
  const t=alNorm(text),changes={};
  const cue=/(quer|queria|gostava|prefir|pass[ao]|mud|alter|ajust|\bpon|\bpoe|\bfaz|treinar|preciso|foco|focar|focus|want|change|switch|make|set|need|would like|prefer|train|more|mais|menos|less|add|acrescent|minut|\d ?min\b|treinos? de|workouts? of|sessions? of|short|long|quick)/.test(t);
  if(!cue)return null;
  let r;try{r=mpParse(text,profile);}catch(_){return null;}
  if(r.days&&/\b(dias|x|vezes|treinos|sessoes|days|times|workouts|sessions)\b/.test(t)&&!/\b(em|in|within|durante|for) \d+ (dias|days)\b/.test(t))changes.days=r.days;
  if(r.minutes)changes.minutes=r.minutes;
  const focus=(r.focus||[]).filter(f=>f&&MP_LABEL.focus[f]);
  if(focus.length&&/foco|focar|concentr|treinar mais|trabalhar mais|enfase|focus|emphasi|work more|train more|target/.test(t))changes.focus=focus;
  const home=/\b(casa|home|sem ginasio|no gym|without (a )?gym)\b/.test(t),gym=/\b(ginasio|gym)\b/.test(t)&&!/sem ginasio|no gym|without (a )?gym/.test(t);
  /* O local só muda com intenção clara: "treinar sem material em casa" ou "posso treinar em casa?" são perguntas, não pedidos. */
  const intent=/(quer|queria|gostava|prefir|preciso|pass[ao]|mud|alter|ajust|\bpon\b|\bpoe\b|\bfaz|want|would like|prefer|need|switch|change|make|set)/.test(t),question=/\?|\b(como|how|posso|podes|can i|should i|devo|sem (material|equipamento|halteres)|no equipment|bodyweight|without (equipment|weights))\b/.test(t);
  if(intent&&!question){if(home&&!gym)changes.place='home';else if(gym&&!home)changes.place='gym';}
  if(/mais dificil|mais pesad|mais intens|mais exigent|harder|more intense|more advanced|subir o nivel|level up/.test(t))changes.level='+';
  if(/mais facil|mais leve|menos intens|easier|lighter|less intense|baixar o nivel/.test(t))changes.level='-';
  if(/mais (um )?dia|mais um treino|one more day|extra day|add a day|\+ ?1 dia/.test(t))changes.days='+';
  if(/menos (um )?dia|menos um treino|one day fewer|one less day|remove a day|fewer days/.test(t))changes.days='-';
  if(/treinos? (mais )?(curto|rapid)|mais curto|mais rapido|shorter|quicker/.test(t)&&!changes.minutes)changes.minutes='short';
  if(/treinos? (mais )?longo|mais longo|longer/.test(t)&&!changes.minutes)changes.minutes='long';
  return Object.keys(changes).length?changes:null;
}

/* Aplica ajustes ao My Plan guardado e devolve a mensagem com o antes e o depois, e o botão de desfazer. */
function alApply(changes){
  const cur=alPlan();
  if(!cur)return alReview();
  const {saved,plan}=cur,before=plan.r,snap=alSnapshot(saved);
  const tweaks={...(saved.tweaks||{})};let where=saved.where;
  const done=[];
  const clampDays=n=>Math.min(6,Math.max(2,n));
  if(changes.days==='+'){tweaks.days=clampDays(before.days+1);}
  else if(changes.days==='-'){tweaks.days=clampDays(before.days-1);}
  else if(typeof changes.days==='number'){tweaks.days=clampDays(changes.days);}
  if(changes.minutes==='short')tweaks.minutes=Math.max(20,before.minutes-15);
  else if(changes.minutes==='long')tweaks.minutes=Math.min(90,before.minutes+15);
  else if(typeof changes.minutes==='number')tweaks.minutes=Math.min(90,Math.max(20,changes.minutes));
  if(Array.isArray(changes.focus))tweaks.focus=[...new Set([...(tweaks.focus||[]),...changes.focus])];
  const idx=MP_LEVELS.indexOf(before.level);
  if(changes.level==='+')tweaks.level=MP_LEVELS[Math.min(2,idx+1)];
  else if(changes.level==='-')tweaks.level=MP_LEVELS[Math.max(0,idx-1)];
  if(changes.place){
    const place=mpAppOnly()?'home':changes.place;
    where={place,equipment:place==='gym'?[]:((saved.where&&saved.where.equipment)||[])};
  }
  const next={...saved,tweaks,where};
  const after=mpPlan(next,0).r;
  const same=after.days===before.days&&after.minutes===before.minutes&&after.level===before.level&&after.place===before.place&&JSON.stringify(after.focus)===JSON.stringify(before.focus);
  if(same){
    const limits=(changes.days==='+'&&before.days>=6)?alL('Já estás no máximo de 6 treinos por semana.','You are already at the maximum of 6 workouts a week.'):(changes.days==='-'&&before.days<=2)?alL('Já estás no mínimo de 2 treinos por semana.','You are already at the minimum of 2 workouts a week.'):(mpAppOnly()&&changes.place==='gym')?alL('A tua assinatura é só para treino em casa. Para treinos no ginásio, passa para o plano Essential ou superior.','Your subscription is home-training only. For gym workouts, upgrade to Essential or above.'):alL('Isso já está assim no teu plano.','Your plan is already like that.');
    return {reply:limits,actions:[{label:alL('Ver o meu plano','See my plan'),act:'go:my_plan'}]};
  }
  mpSave(next);
  if(after.days!==before.days)done.push(alL(`treinos por semana: ${before.days} → **${after.days}**`,`workouts a week: ${before.days} → **${after.days}**`));
  if(after.minutes!==before.minutes)done.push(alL(`duração: ${before.minutes} → **${after.minutes} min**`,`duration: ${before.minutes} → **${after.minutes} min**`));
  if(after.level!==before.level)done.push(alL(`nível: ${mpLab('level',before.level).toLowerCase()} → **${mpLab('level',after.level).toLowerCase()}**`,`level: ${mpLab('level',before.level).toLowerCase()} → **${mpLab('level',after.level).toLowerCase()}**`));
  if(after.place!==before.place)done.push(alL(`local: ${mpLab('place',before.place).toLowerCase()} → **${mpLab('place',after.place).toLowerCase()}**`,`place: ${mpLab('place',before.place).toLowerCase()} → **${mpLab('place',after.place).toLowerCase()}**`));
  const newFocus=after.focus.filter(f=>!before.focus.includes(f));
  if(newFocus.length)done.push(alL(`foco em **${newFocus.map(f=>mpLab('focus',f)).join(', ')}**`,`focus on **${newFocus.map(f=>mpLab('focus',f)).join(', ')}**`));
  const newPlan=mpPlan(next,0);
  const days=newPlan.training.map(d=>`${d.day}: ${d.title}`).join(' · ');
  return {reply:alL(`Feito! Ajustei o teu My Plan:\n\n${done.map(d=>'- '+d).join('\n')}\n\n**Novos treinos:** ${days}.\n\nO plano de treino e as refeições já estão atualizados. Se não gostares, desfaz.`,
    `Done! I adjusted your My Plan:\n\n${done.map(d=>'- '+d).join('\n')}\n\n**New workouts:** ${days}.\n\nYour training plan and meals are already updated. If you do not like it, undo it.`),
    actions:[{label:alL('Ver o plano','See the plan'),act:'go:my_plan'},{label:alL('Desfazer','Undo'),act:'undo',snap}]};
}
function alUndo(snap){
  const saved=mpLoad();
  if(!snap||!saved.profile)return {reply:alL('Não há nada para desfazer.','There is nothing to undo.')};
  mpSave({...saved,tweaks:snap.tweaks,where:snap.where||saved.where});
  return {reply:alL('Desfeito: o teu plano voltou ao que era antes.','Undone: your plan is back to how it was.'),actions:[{label:alL('Ver o plano','See the plan'),act:'go:my_plan'}]};
}
/* Um botão do assistente: ajusta o plano, volta atrás, abre o My Plan ou envia uma frase. */
function alAct(act,snap){
  if(act==='undo')return alUndo(snap);
  if(act==='d+1')return alApply({days:'+'});
  if(act==='d-1')return alApply({days:'-'});
  if(act==='lvl+1')return alApply({level:'+'});
  if(act==='lvl-1')return alApply({level:'-'});
  if(act.startsWith('min:'))return alApply({minutes:Number(act.slice(4))});
  if(act.startsWith('focus:'))return alApply({focus:[act.slice(6)]});
  if(act.startsWith('place:'))return alApply({place:act.slice(6)});
  return null;
}

/* ---------- 3) Dúvidas comuns ---------- */
const alM=()=>{const c=alPlan();return c?c.plan.met:null;};
const AL_DISCLAIMER=['Se tiveres dor forte, uma lesão, uma doença ou tomares medicação, fala com um médico antes de mudares o treino ou a alimentação.','If you have severe pain, an injury, an illness or take medication, talk to a doctor before changing your training or diet.'];
/* [expressão, função que devolve [pt, en]] */
const AL_FAQ=[
  [/quanta proteina|proteina por dia|quanta prote|how much protein|protein (do i need|per day|a day|intake)|preciso de (muita )?proteina/,()=>{const m=alM();return [`Para quem treina, o habitual são **1,4 a 2,0 g de proteína por kg de peso por dia**, repartidos por 3 a 5 refeições (20 a 40 g em cada).${m?` No teu plano são **${m.protein} g por dia**.`:' Com o teu My Plan eu digo-te o número certo.'}`,`For people who train, the usual range is **1.4 to 2.0 g of protein per kg of body weight a day**, spread over 3 to 5 meals (20 to 40 g each).${m?` In your plan it is **${m.protein} g a day**.`:' With your My Plan I can give you the exact number.'}`];}],
  [/quantas calorias|calorias por dia|calorie|how many calories|calories (do i|a day|per day)|deficit|superavit|excedente/,()=>{const m=alM();return [`As calorias dependem do teu peso, altura, idade e atividade. ${m?`No teu plano são **${m.kcal} kcal por dia** (a manutenção seria ≈ ${m.tdee} kcal).`:'Cria o teu My Plan e eu calculo-as.'} Para perder gordura usa-se um défice moderado, e para ganhar músculo um pequeno excedente, sem exageros.`,`Calories depend on your weight, height, age and activity. ${m?`In your plan it is **${m.kcal} kcal a day** (maintenance would be ≈ ${m.tdee} kcal).`:'Create your My Plan and I will work them out.'} To lose fat a moderate deficit is used, and to build muscle a small surplus, nothing extreme.`];}],
  [/quanta agua|beber agua|hidrata|how much water|drink water|hydrat/,()=>{const m=alM();return [`${m?`No teu plano são cerca de **${String(m.water).replace('.',',')} litros por dia**. `:'Uma boa referência são 30 a 35 ml por kg de peso. '}Bebe mais nos dias de treino e de calor, e vai bebendo ao longo do dia. A urina clara é um bom sinal.`,`${m?`In your plan it is about **${m.water} litres a day**. `:'A good rule of thumb is 30 to 35 ml per kg of body weight. '}Drink more on training and hot days, and sip through the day. Pale urine is a good sign.`];}],
  [/barriga|gordura (localizada|abdominal)|spot reduc|belly|flat stomach/,()=>['Não é possível escolher de onde se perde gordura: perde-se no corpo todo, e a barriga costuma ser das últimas zonas. O que resulta é um **défice calórico moderado, treino de força, caminhar todos os dias e dormir bem**. Abdominais fortalecem o músculo, mas não queimam a gordura por cima.','You cannot choose where fat comes off: it comes off the whole body, and the belly is often one of the last places. What works is a **moderate calorie deficit, strength training, daily walking and good sleep**. Crunches strengthen the muscle but do not burn the fat on top.']],
  [/cardio ou (pesos|musculacao|forca)|cardio vs|cardio or (weights|strength)|weights or cardio|preciso de cardio|fazer cardio/,()=>['**Os dois**. A OMS recomenda 150 a 300 minutos de atividade aeróbica moderada por semana **e** força em pelo menos 2 dias. Para perder gordura, a musculação protege o músculo e o cardio (ou caminhar) aumenta o gasto. Para o coração e a resistência, o cardio é essencial.','**Both**. The WHO recommends 150 to 300 minutes of moderate aerobic activity a week **and** strength work on at least 2 days. For fat loss, weights protect muscle and cardio (or walking) increases energy burned. For heart health and endurance, cardio is essential.']],
  [/ganh(ar|o|a) (massa|musculo)|hipertrofia|build muscle|muscle gain|gain muscle|\bbulk(ing)?\b|aumentar (a )?massa|crescer (os )?musculos/,()=>['Para ganhar músculo precisas de 4 coisas: **treinar cada músculo 2 vezes por semana com séries perto do limite, comer um pequeno excedente de calorias, 1,6 a 2 g de proteína por kg e dormir 7 a 9 horas**. Sobe a carga ou as repetições aos poucos. É um processo lento: ganhar 0,25 a 0,5% do peso por semana é um bom ritmo.','To build muscle you need 4 things: **train each muscle twice a week with sets close to failure, eat a small calorie surplus, 1.6 to 2 g of protein per kg and sleep 7 to 9 hours**. Add load or reps gradually. It is a slow process: gaining 0.25 to 0.5% of body weight a week is a good pace.']],
  [/perd(er|o|e|ido)\w* (peso|gordura|kilos|quilos)|emagrec|lose weight|losing weight|fat loss|slim down|cutting|\bcut\b/,()=>{const m=alM();return [`Para perder peso de forma saudável: **défice moderado de calorias, proteína alta (para manter o músculo), treino de força e passos todos os dias**. Um bom ritmo é 0,5 a 1% do peso por semana. ${m&&Math.abs(m.rate)>=0.05?`O teu plano está a ≈ ${String(Math.abs(m.rate)).replace('.',',')} kg por semana.`:'Evita dietas muito restritivas: dão fome e fazem perder músculo.'}`,`To lose weight healthily: **a moderate calorie deficit, high protein (to keep muscle), strength training and daily steps**. A good pace is 0.5 to 1% of body weight a week. ${m&&Math.abs(m.rate)>=0.05?`Your plan is at ≈ ${Math.abs(m.rate)} kg a week.`:'Avoid very restrictive diets: they bring hunger and muscle loss.'}`];}],
  [/creatina|creatine/,()=>['A creatina (monohidratada) é um dos suplementos **mais estudados** e, em pessoas saudáveis, considera-se seguro. Ajuda um pouco a força e a recuperação, mas **não é obrigatória**: o treino, a comida e o sono contam muito mais. Se tens problemas de rins ou tomas medicação, fala primeiro com um médico.','Creatine (monohydrate) is one of the **most studied** supplements and is considered safe for healthy people. It helps a little with strength and recovery but **is not required**: training, food and sleep matter far more. If you have kidney problems or take medication, talk to a doctor first.']],
  [/suplement|whey|bcaa|pre.?treino|pre.?workout|queimador|fat burner|termogenic/,()=>['Os suplementos **não são necessários**: a base é comer bem, treinar e dormir. A proteína em pó (whey ou vegetal) é só uma forma prática de chegar à tua proteína diária. Desconfia de queimadores de gordura e de promessas rápidas. Antes de tomares algum, fala com um profissional de saúde.','Supplements are **not required**: the basics are eating well, training and sleeping. Protein powder (whey or plant) is just a practical way to reach your daily protein. Be wary of fat burners and quick-fix promises. Before taking any, talk to a health professional.']],
  [/descanso entre series|descansar entre series|quanto tempo descans.*serie|rest between sets|how long (should i )?rest/,()=>['Nos exercícios pesados e compostos (agachamento, supino, remada) descansa **2 a 3 minutos**; nos de isolamento (bíceps, laterais) **60 a 90 segundos**. O teu My Plan já indica o descanso de cada exercício.','On heavy compound lifts (squat, bench, row) rest **2 to 3 minutes**; on isolation work (biceps, lateral raises) **60 to 90 seconds**. Your My Plan already lists the rest for each exercise.']],
  [/dias de descanso|descansar|overtrain|sobretreino|recuperacao|recuperar|rest days?|recovery|how long to recover/,()=>['Cada músculo precisa de **cerca de 48 horas** para recuperar, por isso não treines o mesmo grupo 2 dias seguidos com séries intensas. Tem pelo menos **1 a 2 dias de descanso** por semana, dorme 7 a 9 horas e come proteína suficiente. Cansaço constante, mau humor e quebra de rendimento podem ser sinais de excesso de treino.','Each muscle needs **about 48 hours** to recover, so do not train the same group two days in a row with hard sets. Have at least **1 to 2 rest days** a week, sleep 7 to 9 hours and eat enough protein. Constant tiredness, low mood and falling performance can be signs of overtraining.']],
  [/dormir|\bsono\b|sleep|insonia|insomnia/,()=>['Dormir **7 a 9 horas** é das coisas que mais ajudam: é quando o corpo recupera e cresce, e dormir mal aumenta a fome e o desejo de doces. Tenta ter horas regulares, ecrãs fora da cama e o quarto escuro e fresco.','Sleeping **7 to 9 hours** is one of the biggest helps: it is when the body recovers and grows, and poor sleep raises hunger and sugar cravings. Try regular hours, screens out of bed and a dark, cool room.']],
  [/dor muscular|agulhas|doms|crepatura|dores (musculares|depois)|muscle soreness|sore muscles|sore after/,()=>['A dor muscular 24 a 72 horas depois do treino (as "agulhas") é normal, sobretudo quando começas ou mudas de exercício. Ajudam **movimento leve, hidratação, sono e proteína**. Se for uma dor aguda, numa articulação, ou que piora, **para e consulta um profissional**.','Muscle soreness 24 to 72 hours after training is normal, especially when you start or change exercises. **Light movement, hydration, sleep and protein** help. If the pain is sharp, in a joint, or getting worse, **stop and see a professional**.']],
  [/aquec|warm.?up|warm up/,()=>['Aquece **5 a 10 minutos**: cardio leve (passadeira, bicicleta ou saltos), mobilidade das articulações que vais usar e 1 ou 2 séries leves do primeiro exercício. Cada treino do teu My Plan inclui um aquecimento.','Warm up for **5 to 10 minutes**: light cardio (treadmill, bike or jumping jacks), mobility for the joints you will use and 1 or 2 light sets of the first exercise. Every workout in your My Plan includes a warm-up.']],
  [/alongar|alongamento|stretch/,()=>['Alonga **5 a 10 minutos no fim do treino**, ou em dias de descanso. Alongar não evita as dores musculares, mas ajuda a mobilidade e a relaxar. Antes de treinar, prefere mobilidade e movimentos dinâmicos em vez de alongamentos parados.','Stretch **5 to 10 minutes after training**, or on rest days. Stretching does not prevent soreness but helps mobility and relaxation. Before training, prefer mobility and dynamic movements to static stretches.']],
  [/jejum|fasted|intermittent|intermitente/,()=>['O jejum intermitente é só uma forma de organizar as refeições: funciona para algumas pessoas porque ajuda a comer menos, mas **não tem efeito mágico**. O que conta são as calorias e a proteína do dia. Não é recomendado se tens historial de distúrbios alimentares, estás grávida ou tens diabetes sem acompanhamento. Se treinares em jejum e tiveres tonturas, come antes.','Intermittent fasting is just a way of organising meals: it works for some people because it helps them eat less, but **it has no magic effect**. What counts is the day\'s calories and protein. It is not recommended with a history of eating disorders, pregnancy or diabetes without medical follow-up. If you train fasted and feel dizzy, eat first.']],
  [/comer (a )?noite|hidratos (a|de) noite|jantar tarde|depois das 20|eat(ing)? (at|late at) night|eating late|late.?night (snack|eating)|carbs at night/,()=>['Comer à noite **não engorda por si só**: o que conta é o total do dia. Se tiveres fome, escolhe algo com proteína e leve: iogurte grego, queijo fresco ou fruta. Evita refeições muito pesadas mesmo antes de dormir, para dormires melhor.','Eating at night **does not make you fat by itself**: the daily total is what counts. If you are hungry, choose something light with protein: Greek yoghurt, fresh cheese or fruit. Avoid very heavy meals right before bed so you sleep better.']],
  [/quantas refeicoes|refeicoes por dia|meals (a|per) day|meal frequency|how many meals/,()=>['**3 a 5 refeições** é o habitual, mas o número ideal é o que consegues manter. Mais importante do que a frequência é chegar às calorias e à proteína do dia, com 20 a 40 g de proteína por refeição principal.','**3 to 5 meals** is typical, but the ideal number is the one you can stick to. More important than frequency is reaching the day\'s calories and protein, with 20 to 40 g of protein per main meal.']],
  [/cafe|cafeina|coffee|caffeine/,()=>['Para a maioria dos adultos saudáveis, **alguns cafés por dia** são aceitáveis e podem ajudar no treino. Evita-os ao fim do dia para não prejudicar o sono, e vai com calma se tens ansiedade, problemas de coração ou estás grávida.','For most healthy adults **a few coffees a day** are fine and can help training. Avoid them late in the day so they do not hurt your sleep, and go easy if you have anxiety, heart problems or are pregnant.']],
  [/alcool|cerveja|vinho|bebida alcoolica|alcohol|beer|\bwine\b|cocktail/,()=>['O álcool tem muitas calorias (7 kcal por grama), atrapalha o sono e a recuperação e reduz a construção de músculo. Se bebes, faz-o **com moderação e depois de comer**, e bebe água entre as bebidas. Quanto menos, melhor para os teus objetivos.','Alcohol is high in calories (7 kcal per gram), disrupts sleep and recovery and reduces muscle building. If you drink, do it **in moderation and after eating**, and drink water between drinks. The less the better for your goals.']],
  [/antes do treino|depois do treino|pre.?treino|pos.?treino|post.?workout|pre.?workout|before (training|a workout|the gym)|after (training|a workout|the gym)|o que comer (antes|depois)/,()=>['**Antes** (1 a 3 horas): hidratos mais um pouco de proteína, por exemplo iogurte com fruta ou pão com queijo fresco. **Depois** (nas 2 horas seguintes): proteína e hidratos, por exemplo frango com arroz. Não há uma "janela" de 30 minutos: o total do dia importa mais.','**Before** (1 to 3 hours): carbs plus a little protein, for example yoghurt with fruit or bread with fresh cheese. **After** (within 2 hours): protein and carbs, for example chicken with rice. There is no 30-minute "window": the daily total matters more.']],
  [/refeicao livre|cheat meal|batota|fugi a dieta|deslize|exagerei|comi demais|comi mal|binge|ruined my diet/,()=>['Uma refeição não estraga o plano: o que conta é a semana toda. **Não compenses passando fome**; volta à rotina na refeição seguinte, bebe água e dá um passeio. Se te apetece algo em especial, diz-me o que é e eu faço uma versão saudável que cabe nas tuas metas.','One meal does not ruin the plan: the whole week is what counts. **Do not make up for it by starving**; go back to your routine at the next meal, drink water and take a walk. If you fancy something in particular, tell me and I will make a healthy version that fits your goals.']],
  [/quantas vezes (devo )?treinar|treinar por semana|frequencia de treino|quantos dias (devo )?treinar|how often (should i )?(train|work)|times (a|per) week|days (a|per) week should/,()=>{const c=alPlan();return [`Para a maioria das pessoas, **3 a 5 dias por semana** é ótimo; o mínimo recomendado pela OMS é 2 dias de força. ${c?`O teu plano tem **${c.plan.r.days} dias**.`:'Com o teu My Plan eu escolho o número certo para ti.'} É melhor treinar 3 dias todas as semanas do que 6 dias durante duas semanas e desistir.`,`For most people **3 to 5 days a week** is great; the WHO minimum is 2 days of strength work. ${c?`Your plan has **${c.plan.r.days} days**.`:'With your My Plan I pick the right number for you.'} It is better to train 3 days every week than 6 days for two weeks and quit.`];}],
  [/estagn|plateau|parei de evoluir|nao evoluo|nao estou a evoluir|stuck|not (making )?progress|stalled|nao ganho|nao perco/,()=>['Quando a evolução pára, vê estas 4 coisas: **1)** estás a comer o que o plano indica? **2)** dormes 7 a 9 horas? **3)** estás a aumentar a carga ou as repetições com o tempo? **4)** há semanas que não mudas nada? Muitas vezes resolve-se com uma semana leve, mais proteína e mais variação. Posso rever o teu plano de treino.','When progress stalls, check these 4 things: **1)** are you eating what the plan says? **2)** do you sleep 7 to 9 hours? **3)** are you increasing load or reps over time? **4)** have you changed nothing for weeks? It is often fixed by a light week, more protein and more variety. I can review your training plan.'],()=>[{label:alL('Melhorar o meu plano','Improve my plan'),act:'say:'+alL('Melhora o meu plano de treino','Improve my training plan')}]],
  [/comecar a treinar|primeira vez|sou iniciante|nunca treinei|iniciante|como comecar|beginner|getting started|start training|never (trained|worked out)|first time (at|in) the gym/,()=>['Para começar: **2 a 3 treinos por semana de corpo inteiro**, 45 minutos, com poucos exercícios e **boa técnica antes de peso**. Aumenta devagar e dá-te tempo: os primeiros 2 meses são para aprender os movimentos. O teu My Plan faz isto por ti: escolhe exercícios mais simples para iniciantes.','To start: **2 to 3 full-body workouts a week**, 45 minutes, with few exercises and **good technique before weight**. Increase slowly and give yourself time: the first 2 months are for learning the movements. Your My Plan does this for you: it picks simpler exercises for beginners.']],
  [/mulher.*(musculad|volum|masculin|grande)|ficar (muito )?(musculada|grande)|women.*bulky|get bulky|too muscular/,()=>['Não, treinar com pesos **não deixa as mulheres "musculadas" por acaso**: ganhar muito músculo exige anos de treino específico, comida a mais e, muitas vezes, ajuda hormonal. O que se vê é um corpo mais firme, mais forte e com melhor postura. Treina sem receio.','No, lifting weights **does not make women "bulky" by accident**: building a lot of muscle takes years of specific training, extra food and often hormonal help. What you see is a firmer, stronger body with better posture. Train without worry.']],
  [/sem material|sem equipamento|sem halteres|em casa sem|so tenho o corpo|no equipment|bodyweight|without (equipment|weights)|at home with nothing/,()=>['Dá para treinar bem **só com o peso do corpo**: agachamentos, afundos, flexões, pontes de glúteos, remadas debaixo de uma mesa e pranchas. Para ficar mais difícil, abranda os movimentos, faz-os numa perna só ou aumenta as repetições. Posso passar o teu plano para treino em casa.','You can train well **with just your bodyweight**: squats, lunges, push-ups, glute bridges, table rows and planks. To make it harder, slow the movement down, go single-leg or add reps. I can switch your plan to home training.'],()=>[{label:alL('Passar para treino em casa','Switch to home training'),act:'place:home'}]],
  [/agachamento|agachar|squat/,()=>['No agachamento: **pés à largura dos ombros, peito aberto, joelhos na direção dos pés, calcanhares no chão** e desce até onde conseguires com a coluna neutra. Começa só com o peso do corpo ou um peso leve (goblet) e sobe a carga aos poucos. Se tiveres dor no joelho, para e fala com um fisioterapeuta.','For the squat: **feet shoulder-width, chest up, knees tracking over toes, heels down** and go as deep as you can with a neutral spine. Start with bodyweight or a light goblet weight and add load gradually. If you get knee pain, stop and see a physiotherapist.']],
  [/flexoes|flexao|push.?up|pushup/,()=>['Nas flexões: **corpo em linha reta (da cabeça aos calcanhares), cotovelos a cerca de 45º do tronco** e desce o peito até perto do chão. Se for difícil, faz **com as mãos num banco ou na parede**, ou com os joelhos no chão, e vai progredindo.','For push-ups: **body in a straight line (head to heels), elbows about 45º from the torso** and lower your chest close to the floor. If it is hard, do them **with your hands on a bench or the wall**, or on your knees, and progress gradually.']],
  [/barra fixa|elevacoes|pull.?up|chin.?up|pullup|chinup|subir na barra/,()=>['Para chegar às elevações: **1)** remadas (por exemplo, debaixo de uma mesa), **2)** pendurar na barra 20 a 30 segundos, **3)** descidas lentas de 3 a 5 segundos (negativas) e **4)** elevações com um elástico. Em 6 a 12 semanas, muita gente consegue as primeiras.','To work up to pull-ups: **1)** rows (for example under a table), **2)** hanging from the bar for 20 to 30 seconds, **3)** slow 3 to 5 second lowerings (negatives) and **4)** band-assisted pull-ups. In 6 to 12 weeks many people get their first ones.']],
  [/sobrecarga|progressao|progressive overload|aumentar (a )?carga|quando (devo )?subir (o )?peso|when to (increase|add) weight/,()=>['Sobrecarga progressiva é fazer **um pouco mais ao longo do tempo**: mais repetições, mais peso, melhor técnica ou mais séries. Regra simples: quando fizeres todas as repetições previstas com boa técnica em todas as séries, **sobe a carga cerca de 2 a 5%** no treino seguinte. O teu My Plan tem 8 semanas de progressão.','Progressive overload means doing **a little more over time**: more reps, more weight, better form or more sets. A simple rule: when you finish all planned reps with good form in every set, **raise the load by about 2 to 5%** at the next session. Your My Plan has 8 weeks of progression.']],
  [/lesao|lesionei|magoei|dor (no|na|nos|nas) (joelho|ombro|costas|pulso|tornozelo|anca|cotovelo)|injur|hurt my|pain in my|my (knee|shoulder|back|wrist|ankle) hurts/,()=>['Se um movimento **dói** (dor aguda, numa articulação ou que não passa), **para**, não o forces. Podes treinar o resto do corpo. Se a dor continuar mais de alguns dias, consulta um médico ou fisioterapeuta. Se escreveres no teu objetivo a zona magoada (por exemplo, "joelho"), o My Plan evita os exercícios que costumam agravá-la.','If a movement **hurts** (sharp pain, in a joint, or that does not go away), **stop**, do not push through. You can train the rest of your body. If the pain lasts more than a few days, see a doctor or physiotherapist. If you write the injured area in your goal (for example "knee"), My Plan avoids the exercises that usually aggravate it.']],
  [/acucar|doces em excesso|sugar|sweets cravings|vontade de doces|vicio em doces/,()=>['A OMS recomenda que o **açúcar adicionado** fique abaixo de 10% das calorias do dia. Para a vontade de doces: **dorme bem, come proteína e fibra nas refeições, e tem fruta e iogurte à mão**. Se te apetece um doce em concreto, diz-me qual e eu faço uma versão saudável.','The WHO recommends keeping **added sugar** below 10% of daily calories. For sweet cravings: **sleep well, eat protein and fibre at meals, and keep fruit and yoghurt handy**. If you fancy a specific sweet, tell me which and I will make a healthy version.']],
  [/fibra|legumes|vegetais|verduras|fibre|fiber|vegetables|veggies/,()=>['Procura **cerca de 25 a 30 g de fibra por dia** e 400 g ou mais de fruta e legumes: ajudam a saciar, a digestão e o coração. Sopa, salada, leguminosas, fruta inteira e cereais integrais são fáceis de juntar às refeições.','Aim for **about 25 to 30 g of fibre a day** and 400 g or more of fruit and vegetables: they help fullness, digestion and heart health. Soup, salad, pulses, whole fruit and wholegrains are easy to add to meals.']],
  [/balanca|peso (nao )?(desce|sobe|parado)|oscila|scale|weight (not|doesn.t) (change|move|drop)|weight fluctuat/,()=>['O peso na balança **oscila 1 a 2 kg por dia** com água, sal, hidratos e digestão. Compara a **média da semana** e mede a cintura e a roupa. Se a média não mexer durante 2 a 3 semanas, aí sim ajusta ligeiramente as calorias ou os passos.','Scale weight **fluctuates 1 to 2 kg a day** with water, salt, carbs and digestion. Compare the **weekly average** and also measure your waist and how clothes fit. If the average does not move for 2 to 3 weeks, then adjust calories or steps slightly.']],
  [/idade|sou (velho|velha|idoso|idosa)|50 anos|60 anos|age.*(train|gym)|too old|older adults?/,()=>['Treinar com pesos faz bem **em qualquer idade**, e a força ajuda a manter autonomia e ossos fortes. Começa devagar, com boa técnica, e aumenta aos poucos. Se tens problemas de saúde, toma medicação ou és muito sedentário, fala com o teu médico antes de começar.','Strength training is good **at any age**, and strength helps keep independence and strong bones. Start slowly with good technique and build up gradually. If you have health problems, take medication or are very sedentary, talk to your doctor before starting.']],
  [/gravida|gravidez|amament|pregnan|breastfeed|doenca|diabetes|hipertensao|colesterol|tensao alta|medicacao|medication|disease|blood pressure/,()=>['Com **gravidez, amamentação, doença ou medicação**, o treino e a alimentação devem ser acompanhados por um médico ou nutricionista, e eu não os posso substituir. Posso dar-te ideias gerais, mas confirma sempre com o teu profissional de saúde.','With **pregnancy, breastfeeding, illness or medication**, training and diet should be supervised by a doctor or dietitian, and I cannot replace them. I can give general ideas, but always confirm with your health professional.']],
  [/vegetarian|vegano|vegan|proteina vegetal|plant.?based|sem carne/,()=>['É totalmente possível ganhar músculo sem carne: junta **leguminosas, tofu, tempeh, seitan, ovos e lacticínios (se comeres), frutos secos e cereais integrais**, e distribui a proteína ao longo do dia. Quem é vegano deve falar com um profissional sobre a **vitamina B12**, que não existe em alimentos vegetais. O teu My Plan já respeita a dieta que indicares.','Building muscle without meat is entirely possible: combine **pulses, tofu, tempeh, seitan, eggs and dairy (if you eat them), nuts and wholegrains**, and spread protein through the day. Vegans should talk to a professional about **vitamin B12**, which plant foods do not provide. Your My Plan already respects the diet you give.']],
  [/ideias de lanches?|lanche saudavel|snack ideas|healthy snacks?|o que (posso )?lanchar|petisco/,()=>['Lanches simples com proteína: **iogurte grego com fruta, queijo fresco com tomate, ovo cozido, húmus com cenoura, tosta de arroz com atum, uma mão de frutos secos**. No teu My Plan há 3 opções de lanche já ajustadas às tuas metas, e posso fazer uma versão saudável do que te apetecer.','Simple snacks with protein: **Greek yoghurt with fruit, fresh cheese with tomato, a boiled egg, hummus with carrot, rice cake with tuna, a handful of nuts**. In your My Plan there are 3 snack options already fitted to your goals, and I can make a healthy version of whatever you fancy.']],
  [/motiva|sem vontade|preguica|desanim|desistir|motivation|lazy|cannot be bothered|give up|can.t be bothered/,()=>['A motivação vai e vem; o que aguenta é o **hábito**. Marca o treino na agenda, começa por sessões curtas (20 minutos contam), prepara a roupa na véspera e regista os treinos: ver a evolução motiva. Faz também os desafios da app para ganhar pontos. Um treino curto é sempre melhor do que nenhum.','Motivation comes and goes; what lasts is **habit**. Schedule your workout, start with short sessions (20 minutes count), lay out your kit the night before and log your workouts: seeing progress motivates. Take on the app challenges for points too. A short workout always beats none.']],
  [/(que|qual).*(exercicio|treino).*(melhor|ideal)|best exercises?|best workout|melhores exercicios/,()=>['Os melhores exercícios são os **compostos**, que trabalham vários músculos: agachamento, peso morto, supino ou flexões, remadas, elevações e prancha. O ideal é o que consegues fazer **com boa técnica e todas as semanas**. O teu My Plan escolhe-os para o teu local e nível.','The best exercises are **compound** ones that work several muscles: squat, deadlift, bench press or push-ups, rows, pull-ups and planks. The ideal ones are those you can do **with good form every week**. Your My Plan picks them for your place and level.']],
];

/* ---------- Conversa geral ---------- */
function alHelp(note){
  return {reply:`${note?note+'\n\n':''}${alL('Posso ajudar-te com:','I can help you with:')}\n\n- ${alL('**Refeições que te apetecem**: diz-me o que queres comer (pizza, hambúrguer, gelado, bolo, bacalhau à Brás…) e eu faço uma versão saudável, com as quantidades certas para as tuas metas.','**Meals you crave**: tell me what you want to eat (pizza, burger, ice cream, cake, salt cod…) and I will make a healthy version with the right amounts for your goals.')}\n- ${alL('**O teu plano de treino**, em casa ou no ginásio: diz "melhora o meu plano", "quero 4 dias", "foco em glúteos" ou "passa para casa" e eu ajusto-o.','**Your training plan**, at home or at the gym: say "improve my plan", "I want 4 days", "focus on glutes" or "switch to home" and I will adjust it.')}\n- ${alL('**Dúvidas de fitness e nutrição**: proteína, calorias, descanso, suplementos, técnica, lesões, perder gordura, ganhar músculo…','**Fitness and nutrition questions**: protein, calories, rest, supplements, technique, injuries, fat loss, muscle gain…')}`,
    actions:[]};
}
/* A resposta do modo básico a uma mensagem. Devolve {reply, actions?, craving?}. */
function alReply(text,last){
  const t=alNorm(text);
  if(!t)return alHelp('');
  const cur=alPlan(),profile=cur?cur.saved.profile:null;
  /* 1) pedidos concretos ao plano de treino (só se a frase fala de treino, para "pizza 3 vezes por semana" não o mudar) */
  if(profile&&alTalksTraining(t)){const req=alPlanRequest(text,profile);if(req)return alApply(req);}
  /* 2) vontades */
  const craving=alFindCraving(t);
  if(craving)return alCravingReply(craving,0);
  if(last&&last.id&&/\b(outra|outro|diferente|mais uma|another|different|something else|other version)\b/.test(t)){
    const c=AL_CRAVINGS.find(x=>x.id===last.id);
    if(c)return alCravingReply(c,(last.variant||0)+1);
  }
  /* 3) rever o plano de treino */
  if(alWantsReview(t))return alReview();
  /* 4) dúvidas comuns */
  for(const [re,answer,actions] of AL_FAQ)if(re.test(t)){
    const [pt,en]=answer();
    return {reply:alL(pt,en)+'\n\n'+alL('Informação geral: não substitui um profissional de saúde.','General information: it does not replace a health professional.'),actions:actions?actions():[]};
  }
  /* 5) conversa */
  if(/^(ola|oi|bom dia|boa tarde|boa noite|hey|hello|hi|hi there|good (morning|afternoon|evening))\b/.test(t))return alHelp(alL('Olá! Sou o teu assistente de treino e nutrição.','Hi! I am your training and nutrition assistant.'));
  if(/obrigad|thank|valeu|brigado/.test(t))return {reply:alL('De nada! Se precisares de mais alguma coisa, é só dizer. Bom treino! 💪','You are welcome! If you need anything else, just ask. Have a great workout! 💪'),actions:[]};
  if(/o que (sabes|consegues|podes) fazer|ajuda|help|what can you do|como funcionas|how do you work|comandos/.test(t))return alHelp('');
  return alHelp(alL('Ainda não percebi bem esse pedido (estou no modo básico, sem IA).','I did not quite get that (I am in basic mode, without AI).'));
}
