// Shared by the Worker (worker/*.mjs) and the browser (app.js): default quiz questions and topics.
// Taken from the prototype; the admin edits them in "Aparıcı paneli".
export const SITE_QUESTIONS = [
  {topic: "company", url: "https://ecolife.az/about",
   ru: {q: "Где находится производство Ecolife?", a: "В Баку", w: ["В Стамбуле", "В Тбилиси"]},
   az: {q: "Ecolife-ın istehsalatı harada yerləşir?", a: "Bakıda", w: ["İstanbulda", "Tbilisidə"]}},
  {topic: "light", url: "https://ecolife.az/about",
   ru: {q: "Какой индекс цветопередачи заложен в оптику Ecolife?", a: "CRI 95+", w: ["CRI 60", "CRI 70"]},
   az: {q: "Ecolife optikasında rəngötürmə indeksi neçədir?", a: "CRI 95+", w: ["CRI 60", "CRI 70"]}},
  {topic: "light", url: "https://ecolife.az/about",
   ru: {q: "Какой показатель ослеплённости UGR у оптики Ecolife?", a: "UGR < 19", w: ["UGR < 40", "UGR < 30"]},
   az: {q: "Ecolife optikasında UGR göstəricisi neçədir?", a: "UGR < 19", w: ["UGR < 40", "UGR < 30"]}},
  {topic: "design", url: "https://ecolife.az/about",
   ru: {q: "В какой программе инженеры Ecolife делают светотехнический расчёт?", a: "Dialux Evo", w: ["Photoshop", "Excel"]},
   az: {q: "Ecolife mühəndisləri işıq hesabatını hansı proqramda hazırlayır?", a: "Dialux Evo", w: ["Photoshop", "Excel"]}},
  {topic: "products", url: "https://ecolife.az/about",
   ru: {q: "Из какого материала Ecolife делает световые профили?", a: "Из алюминия", w: ["Из пластика", "Из дерева"]},
   az: {q: "Ecolife işıq profillərini hansı materialdan hazırlayır?", a: "Alüminiumdan", w: ["Plastikdən", "Ağacdan"]}},
  {topic: "company", url: "https://ecolife.az/projects/cop-29",
   ru: {q: "Какое международное событие в Баку в 2024 году освещала Ecolife?", a: "COP29", w: ["Евровидение", "Формула-1"]},
   az: {q: "Ecolife 2024-cü ildə Bakıda hansı beynəlxalq tədbiri işıqlandırıb?", a: "COP29", w: ["Avroviziya", "Formula-1"]}},
  {topic: "products", url: "https://ecolife.az/catalog/triproof-ecl16713",
   ru: {q: "Какая степень защиты у светильника Triproof ECL16713?", a: "IP66", w: ["IP20", "IP44"]},
   az: {q: "Triproof ECL16713 lampasının qorunma dərəcəsi nədir?", a: "IP66", w: ["IP20", "IP44"]}},
  {topic: "products", url: "https://ecolife.az/catalog/triproof-ecl16713",
   ru: {q: "Какая цветовая температура у Triproof ECL16713?", a: "4000K, нейтральный белый", w: ["2700K, тёплый", "6500K, холодный"]},
   az: {q: "Triproof ECL16713 lampasının rəng temperaturu nədir?", a: "4000K, neytral ağ", w: ["2700K, isti", "6500K, soyuq"]}},
  {topic: "products", url: "https://ecolife.az/",
   ru: {q: "Какие системы освещения выпускает Ecolife?", a: "Линейные, магнитные и трековые", w: ["Только люстры", "Только уличные фонари"]},
   az: {q: "Ecolife hansı işıqlandırma sistemlərini istehsal edir?", a: "Xətti, maqnit və trek", w: ["Yalnız çilçıraqlar", "Yalnız küçə fənərləri"]}}
];
export const EXTRA_QUESTIONS = [
  {topic: "light", url: "https://ecolife.az/catalog",
   ru: {q: "В чём измеряют световой поток?", a: "В люменах (лм)", w: ["В ваттах (Вт)", "В кельвинах (K)"]},
   az: {q: "İşıq axını nə ilə ölçülür?", a: "Lümenlə (lm)", w: ["Vattla (W)", "Kelvinlə (K)"]}},
  {topic: "light", url: "https://ecolife.az/catalog",
   ru: {q: "Какой свет даёт цветовая температура 2700–3000 K?", a: "Тёплый белый", w: ["Холодный белый", "Дневной голубоватый"]},
   az: {q: "2700–3000 K rəng temperaturu hansı işığı verir?", a: "İsti ağ", w: ["Soyuq ağ", "Mavimtıl gündüz"]}},
  {topic: "light", url: "https://ecolife.az/catalog",
   ru: {q: "Что показывает первая цифра в маркировке IP?", a: "Защиту от пыли и твёрдых частиц", w: ["Защиту от воды", "Мощность светильника"]},
   az: {q: "IP işarəsində birinci rəqəm nəyi göstərir?", a: "Toz və bərk hissəciklərdən qorunmanı", w: ["Sudan qorunmanı", "Lampanın gücünü"]}},
  {topic: "light", url: "https://ecolife.az/catalog",
   ru: {q: "Что означает единица lm/W?", a: "Сколько света даёт 1 ватт (эффективность)", w: ["Срок службы лампы", "Угол рассеивания"]},
   az: {q: "lm/W vahidi nəyi bildirir?", a: "1 vattın verdiyi işıq (səmərəlilik)", w: ["Lampanın istismar müddəti", "Şüalanma bucağı"]}},
  {topic: "design", url: "https://ecolife.az/solutions/residential-lighting",
   ru: {q: "Какой свет обычно выбирают для уютной спальни?", a: "Тёплый, 2700–3000 K", w: ["Холодный, 6500 K", "Только цветной RGB"]},
   az: {q: "Rahat yataq otağı üçün adətən hansı işıq seçilir?", a: "İsti, 2700–3000 K", w: ["Soyuq, 6500 K", "Yalnız rəngli RGB"]}},
  {topic: "design", url: "https://ecolife.az/solutions/office-lighting",
   ru: {q: "Что значит низкий UGR в офисном освещении?", a: "Свет меньше слепит", w: ["Свет ярче", "Свет теплее"]},
   az: {q: "Ofis işıqlandırmasında aşağı UGR nə deməkdir?", a: "İşıq gözü daha az qamaşdırır", w: ["İşıq daha parlaqdır", "İşıq daha istidir"]}},
  {topic: "design", url: "https://ecolife.az/catalog",
   ru: {q: "Чем лучше подсветить картину на стене?", a: "Направленным спотом с узким углом", w: ["Широкой LED-панелью", "Уличным прожектором"]},
   az: {q: "Divardakı tablonu nə ilə işıqlandırmaq daha yaxşıdır?", a: "Dar bucaqlı yönəldilmiş spotla", w: ["Geniş LED panellə", "Küçə proyektoru ilə"]}}
];
export const DEFAULT_TOPICS = [
  {id: "products", ru: "Продукты", az: "Məhsullar", on: true},
  {id: "light", ru: "Знание света", az: "İşıq bilikləri", on: true},
  {id: "design", ru: "Дизайн", az: "Dizayn", on: true},
  {id: "company", ru: "О компании", az: "Şirkət haqqında", on: true}
];

export const JOKER_TYPES = ["moves", "points", "gift", "reveal"];
export const DEFAULT_JOKERS = [{id: "j1", ru: "Джокер", az: "Joker", count: 1, type: "moves", value: 1}];

// Default host settings (the prototype's initial values).
export function defaultSettings(){
  return {
    words: ["ECOLIFE"],
    tries: 7,
    prize: {ru: "Скидка 10% на светильник", az: "İşıqlandırıcıya 10% endirim", photo: ""},
    jokers: JSON.parse(JSON.stringify(DEFAULT_JOKERS)),
    quiz: true,
    topics: JSON.parse(JSON.stringify(DEFAULT_TOPICS)),
    questions: defaultQuestions(),
    maxPerDay: 3,
    gapHours: 5
  };
}
export function defaultQuestions(){
  return JSON.parse(JSON.stringify([...SITE_QUESTIONS, ...EXTRA_QUESTIONS])).map((q, i) => ({id: "d" + (i + 1), ...q, on: true}));
}

// Same as the prototype: Azerbaijani upper-casing when the word has Azerbaijani letters.
export function upper(s){ return String(s).toLocaleUpperCase(/[ıiİəğşçöü]/i.test(s) ? "az" : "ru"); }
export function cleanWord(s){ return upper(String(s || "").trim()).replace(/\s+/g, ""); }
export const WORD_RE = /^[A-ZÇƏĞİÖŞÜА-ЯЁ]{2,12}$/;

// A question can be asked when it is on, its topic is on, and both languages have a question, an answer and 2 wrong answers.
export function usableQuestions(questions, topics){
  const onT = new Set((topics || []).filter(t => t.on !== false).map(t => t.id));
  const known = new Set((topics || []).map(t => t.id));
  return (questions || []).filter(q => q.on !== false && (!q.topic || onT.has(q.topic) || !known.has(q.topic))
    && ["ru", "az"].every(l => q[l]?.q && q[l]?.a && q[l]?.w?.length >= 2));
}
