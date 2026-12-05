// 🤥 Lažov
// Na TV-u je čudno (ali tačno) pitanje. Svako na telefonu smisli uverljiv LAŽAN odgovor.
// Laži se mešaju sa tačnim odgovorom, pa svi glasaju šta misle da je istina.
// Poeni: pogodiš istinu +2 · za svakog ko poveruje u tvoju laž +1.
// Tajne (laži pre glasanja, koji odgovor je istina, ko je šta napisao, ko je za šta glasao)
// stoje u poljima sa „_“ i stižu na telefone tek na otkrivanju.
import { esc, shuffle } from '../ui.js';
import { L, byLang, getLang } from '../i18n.js';
import { P, choiceButtons, intro, introPhone, normalize, pickFresh, pickTwists, randPick, randStep, reactBar, sameAnswer, since, startTimer, stopTimer, takeDraft, textForm, timerHost, timerPhone, toLatin, twistBadge } from './common.js';
import { sparks, stamp } from '../art/bfx.js';
import { liarArt, sealArt } from '../art/liar.js';

export const meta = {
  id: 'liar',
  get name() { return L('Lažov', 'Liar'); },
  emoji: '🤥',
  min: 3,
  get rules() { return L('Smisli <b>uverljiv lažni odgovor</b> na čudno pitanje. Onda svi biraju šta je istina. Pogodiš istinu <b>+2</b>, a za svakog koga prevariš <b>+1</b>.', 'Make up a <b>believable fake answer</b> to an odd question. Then everyone picks which one is the truth. Spot the truth <b>+2</b>, and <b>+1</b> for everyone you fool.'); },
};

// Crtež umesto emotikona na uvodnom ekranu (TV i telefon).
const hero = () => ({ ...meta, emoji: `<span class="intro-art ia-liar">${liarArt({ grow: 0.75, from: 0.1 })}</span>` });

const TRUTH = 2;
const FOOLED = 1;

// 🌀 Preokreti: svaka runda može da ima drugačije pravilo (vidi pickTwists u common.js).
// Prvi je uvek „klasika“. `fits` = koja pitanja odgovaraju preokretu (npr. samo ona sa brojem).
const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🤥', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'fast', emoji: '⚡', get name() { return L('Brzo!', 'Quick!'); }, get hint() { return L('Samo 20 sekundi za laž', 'Only 20 seconds to lie'); } },
  { id: 'short', emoji: '✂️', get name() { return L('Kratko', 'Short'); }, get hint() { return L('Laž od najviše 2 reči', 'Your lie: 2 words max'); } },
  { id: 'letter', emoji: '🔤', get name() { return L('Prvo slovo', 'First letter'); }, get hint() { return L('Istina počinje ovim slovom — i tvoja laž mora', 'The truth starts with this letter — so must your lie'); } },
  { id: 'numbers', emoji: '🔢', get name() { return L('Brojevi', 'Numbers'); }, get hint() { return L('Odgovor je broj — i u laži mora biti broj', 'The answer is a number — your lie needs one too'); } },
  { id: 'master', emoji: '🎭', get name() { return L('Majstor laži', 'Master liar'); }, get hint() { return L('+2 za svakog koga prevariš', '+2 for everyone you fool'); } },
  { id: 'funny', emoji: '😂', get name() { return L('Najsmešnija laž', 'Funniest lie'); }, get hint() { return L('Posle glasanja biraš i najsmešniju laž: autor +1', 'After voting, pick the funniest lie too: its author +1'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g?.tw) ?? TWISTS[0];
const wordsIn = (text) => shown(text).split(' ').filter(Boolean).length;
const FITS = {
  short: (q) => wordsIn(q[1]) <= 2,
  // Slovo ne sme da oda istinu: bez brojeva, bez predloga na početku („na Veneri“), bar 3 slova.
  letter: (q) => { const s = shown(q[1]); return /^[a-z]/.test(s) && s.length >= 3 && keyOf(q[1])[0] === s[0] && !/\d/.test(s); },
  numbers: (q) => /\d/.test(keyOf(q[1])),
};
// Vreme za pisanje i glasanje se menja od runde do runde (sekunde).
const writeMs = (t) => (t.id === 'fast' ? 20 : t.id === 'short' ? randStep(30, 40, 5) : randStep(40, 55, 5)) * 1000;
const voteMs = (t) => (t.id === 'fast' ? 15 : t.id === 'funny' ? randStep(30, 35, 5) : randStep(20, 30, 5)) * 1000;

// Da li laž poštuje pravilo runde (proverava i telefon, da odmah javi, i domaćin).
function ruleError(g, text) {
  const s = shown(text);
  if (g.tw === 'short' && wordsIn(text) > 2) return 'long';
  if (g.tw === 'letter' && s[0] !== g.letter) return 'letter';
  if (g.tw === 'numbers' && !/\d/.test(s)) return 'number';
  return null;
}

// --- isti izgled za sve odgovore ---
// Laži stižu malim slovima i bez kvačica, a istina je napisana lepo — to bi je odalo.
// Zato se SVI odgovori prikazuju isto: mala slova, latinica bez kvačica, brojevi ciframa, bez tačke na kraju.
const NUM = {
  sr: { nula: 0, jedan: 1, jedna: 1, jedno: 1, dva: 2, dve: 2, tri: 3, cetiri: 4, pet: 5, sest: 6, sedam: 7, osam: 8, devet: 9, deset: 10, jedanaest: 11, dvanaest: 12, trinaest: 13, cetrnaest: 14, petnaest: 15, sesnaest: 16, sedamnaest: 17, osamnaest: 18, devetnaest: 19, dvadeset: 20, trideset: 30, cetrdeset: 40, pedeset: 50, sezdeset: 60, sedamdeset: 70, osamdeset: 80, devedeset: 90 },
  en: { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 },
};
// „tri“ → 3, „dvadeset i dva“ / „twenty-two“ → 22 (tekst je već bez kvačica)
function digits(text) {
  const map = NUM[getLang()] ?? NUM.sr;
  return text
    .replace(/[a-z]+/g, (w) => (w in map ? String(map[w]) : w))
    .replace(/\b([2-9]0)(?:-| i | and | )([1-9])\b/g, (_, t, u) => String(Number(t) + Number(u)));
}

const plain = (text) => toLatin(text).replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');

// Kako se odgovor prikazuje (na TV-u i telefonima) — isto za istinu i za laži.
export function shown(text) {
  return digits(plain(text)
    .replace(/[’‘`´]/g, '\'')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'„“”«»(\-–—]+/, '')
    .replace(/["'„“”«»).!?,;:…\-–—]+$/, '')
    .trim());
}

// Ključ za poređenje: bez interpunkcije, brojevi ciframa, bez predloga/članova na početku.
const LEAD = { sr: /^(na|od|u|iz|po|sa|za|kao|oko|otprilike) /, en: /^(the|an|a|about|around|roughly|on|in|of|by|from) / };
function keyOf(text) {
  let k = digits(normalize(text));
  const lead = LEAD[getLang()] ?? LEAD.sr;
  for (let i = 0; i < 2; i++) k = k.replace(lead, '');
  return k;
}
const numsOf = (k) => k.match(/\d+/g)?.join(' ') ?? '';
const hasWords = (hay, needle) => needle.length >= 3 && ` ${hay} `.includes(` ${needle} `);

// Da li je „laž“ zapravo tačan odgovor (ili preblizu): ista reč sa greškom/padežom, isti broj, ili sadrži istinu.
export function tooTrue(lie, truths) {
  const a = keyOf(lie);
  if (!a) return false;
  return truths.some((t) => {
    const b = keyOf(t);
    if (!b) return false;
    if (a === b || sameAnswer(a, b)) return true;
    if (/\d/.test(b)) return numsOf(a) === numsOf(b); // „3“ = „tri“ = „tri srca“; „38 minuta“ ≠ „oko 40 minuta“
    // isti koren („kolibri“ / „kolibrija“), ili jedno sadrži drugo („piletina iz kfc“ ⊃ „kfc“)
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    if (s.length >= 5 && l.startsWith(s) && l.length - s.length <= 3) return true;
    return hasWords(a, b) || (a.length >= 4 && hasWords(b, a));
  });
}

// Samo proverene činjenice. [pitanje, istina, 'drugi|tačni|oblici' (nije obavezno)]
// Istina je kratka, kao i laži (inače bi je dužina odala).
const QUESTIONS = () => byLang({ sr: [
  ['Koliko srca ima hobotnica?', '3'],
  ['Kog oblika je izmet vombata?', 'Kocke', 'kocka|kockast|kockasti|kockice'],
  ['Kako se na engleskom zove jato sova (u prevodu)?', 'Parlament', 'skupstina'],
  ['Kako se na engleskom zove jato vrana (u prevodu)?', 'Ubistvo', 'umorstvo'],
  ['Na kojoj planeti dan traje duže od godine?', 'Na Veneri', 'venera'],
  ['Od čega su pravljene prve loptice za golf?', 'Od drveta', 'drvo|drvene|drvena'],
  ['Koja ptica može da leti unazad?', 'Kolibri'],
  ['Koje ptice je Nikola Tesla hranio i lečio u hotelskoj sobi?', 'Golubove', 'golub|golubice'],
  ['S kojim brojem je Nikola Tesla bio opsednut?', '3'],
  ['Koliko očiju ima pčela?', '5'],
  ['Šta mnogi Japanci tradicionalno jedu za Božić?', 'Piletinu iz KFC-a', 'kfc|piletina|pohovana piletina'],
  ['Koliko minuta je trajao najkraći rat u istoriji?', 'Oko 40', '38|39|40|45'],
  ['Koje boje je bio Kip slobode kad je postavljen?', 'Bakarne', 'braon|smedje|bakar|boje bakra|crvenkaste|bronzane'],
  ['Koja kopnena životinja ima najveće oči?', 'Noj'],
  ['Koje boje je koža polarnog medveda ispod krzna?', 'Crne', 'crna'],
  ['Koja životinja ima otiske prstiju skoro iste kao čovek?', 'Koala'],
  ['U kojoj zemlji je izmišljena havajska pica?', 'U Kanadi', 'kanada'],
  ['Kleopatra je živela bliže sletanju na Mesec nego gradnji čega?', 'Velike piramide', 'piramide|piramida|keopsove piramide'],
  ['Kako se prvobitno zvao Gugl?', 'BackRub', 'bekrab|back rub'],
  ['Protiv kojih životinja je Australija 1932. vodila (i izgubila) rat?', 'Protiv emua', 'emu|emui|emuova'],
  ['Koja zemlja ima više piramida od Egipta?', 'Sudan'],
  ['Šta je Petar Veliki oporezovao u Rusiji?', 'Brade', 'brada|bradu'],
  ['Koje životinje su napale Napoleona u lovu koji su mu priredili?', 'Zečevi', 'zec|zecevi|kunici|kunic'],
  ['Koliko godina je Ajfelov toranj trebalo da stoji pre rušenja?', '20'],
  ['Koje voće se u Engleskoj 18. veka iznajmljivalo da se pokaže gostima?', 'Ananas'],
  ['Čime je londonska „budilica“ Meri Smit gađala prozore da probudi radnike?', 'Suvim graškom', 'grasak|graskom|duvaljkom'],
  ['Šta Vikinzi, suprotno crtaćima, nikad nisu nosili?', 'Šlemove sa rogovima', 'rogove|rogovi|slem sa rogovima'],
  ['U čemu su se takmičili sportisti na antičkim olimpijskim igrama?', 'Goli', 'go|golo|nagi|bez odece|ni u cemu'],
  ['Ko je prvi nosio štikle?', 'Perzijski konjanici', 'muskarci|konjanici|vojnici|persijanci'],
  ['Gde se danas nalazi stari Londonski most, prodat 1968?', 'U Arizoni', 'arizona|amerika|sad'],
  ['Koja zemlja je po površini veća od Plutona?', 'Rusija'],
  ['Koja zemlja ima više jezera nego ceo ostatak sveta zajedno?', 'Kanada'],
  ['Koja zemlja ima najviše ostrva na svetu?', 'Švedska'],
  ['Koja je najveća zemlja na svetu bez ijedne stalne reke?', 'Saudijska Arabija', 'arabija'],
  ['Na kom jeziku može da se izabere meni bankomata u Vatikanu?', 'Na latinskom', 'latinski'],
  ['Šta kraljici Elizabeti II nije trebalo za put u inostranstvo?', 'Pasoš'],
  ['Šta je zapravo Big Ben?', 'Zvono'],
  ['Kako je prvobitno glasio natpis HOLLYWOOD na brdu?', 'Hollywoodland', 'holivudlend|holivud lend'],
  ['Koja srpska reč je ušla u skoro sve jezike sveta?', 'Vampir'],
  ['Šta na latinskom znači ime automobila Volvo?', 'Kotrljam se', 'kotrljam|valjam se'],
  ['Po čemu je Pepsi dobio ime?', 'Po lošem varenju', 'dispepsija|varenje|pepsin'],
  ['Iz koje zemlje je sladoled Häagen-Dazs?', 'Iz Amerike', 'amerika|sad|njujork|bronks'],
  ['U kojoj zemlji je izmišljena Fanta?', 'U Nemačkoj', 'nemacka'],
  ['Ko je izmislio sladoled na štapiću?', 'Dečak od 11 godina', 'dete|decak|klinac'],
  ['Koja zemlja ima automatsku pušku na zastavi?', 'Mozambik'],
  ['Šta je prvi proizvod ikad skeniran bar-kodom?', 'Žvake', 'zvaka|zvakaca guma|guma za zvakanje'],
  ['Gde je snimljen prvi video na Jutjubu?', 'U zoo-vrtu', 'zoo|zoo vrt|zooloski vrt'],
  ['Šta je pisalo u prvoj SMS poruci ikad (1992)?', 'Srećan Božić', 'merry christmas'],
  ['Šta je Nintendo proizvodio pre video-igara?', 'Karte za igranje', 'karte|igrace karte'],
  ['Šta je Samsung prodavao kad je počeo?', 'Sušenu ribu', 'riba|ribu'],
  ['Šta je Nokia proizvodila kad je počela?', 'Papir'],
  ['Šta je Lamborgini proizvodio pre sportskih automobila?', 'Traktore', 'traktor'],
  ['Šta Pežo pravi još od pre automobila, i dan-danas?', 'Mlinove za biber', 'mlin|mlinove|biber'],
  ['Koja firma proizvede najviše gumenih točkova na svetu?', 'Lego'],
  ['Od čega je napravljena prva lutka Žabca Kermita?', 'Od maminog kaputa', 'kaput|kaputa|mantil'],
  ['Šta je Mario po zanimanju bio pre nego što je postao vodoinstalater?', 'Stolar', 'drvodelja'],
  ['Šta je, po kompaniji Sanrio, zapravo Hello Kitty?', 'Devojčica', 'devojka|dete|cura'],
  ['Ko je 1966. pronašao ukradeni pehar Svetskog prvenstva u fudbalu?', 'Pas', 'kuce|kuca|pas pikls'],
  ['Šta je bio prvi koš u košarci?', 'Korpa za breskve', 'korpa|kotarica'],
  ['Koji sport je astronaut Alan Šepard igrao na Mesecu?', 'Golf'],
  ['Koja igra iz dvorišta je bila olimpijski sport do 1920?', 'Potezanje konopca', 'konopac|vucenje konopca|natezanje konopca'],
  ['Šta nema španska himna?', 'Reči', 'tekst|stihove|stihovi'],
  ['Koja pesma je prva odsvirana u svemiru?', 'Zvončići', 'jingle bells'],
  ['Šta nema Mona Liza?', 'Obrve', 'obrva'],
  ['Koja planeta bi plutala u ogromnoj kadi sa vodom?', 'Saturn'],
  ['Na šta miriše prašina sa Meseca, po astronautima?', 'Na barut', 'barut'],
  ['Koje boje je zalazak Sunca na Marsu?', 'Plave', 'plav|plava'],
  ['Koja živa bića su prva poslata u svemir (1947)?', 'Vinske mušice', 'musice|vocne musice'],
  ['Šta astronauti jedu umesto hleba, da se mrvice ne razlete?', 'Tortilje', 'tortilja|tortilju'],
  ['Koji ukus mačka ne može da oseti?', 'Slatko', 'sladak|secer|slatkis'],
  ['Šta sova ne može da pomeri?', 'Oči', 'oko'],
  ['Šta pingvin poklanja ženki kad se udvara?', 'Kamenčić', 'kamen|kamencic'],
  ['Šta rade morske vidre dok spavaju, da ih struja ne razdvoji?', 'Drže se za ruke', 'za ruke|drze se za sape|za sape'],
  ['Gde se nalazi srce škampa?', 'U glavi', 'glava'],
  ['Čime leptiri osećaju ukus?', 'Nogama', 'noge|stopalima'],
  ['Koja velika domaća životinja ne može da povraća?', 'Konj'],
  ['Čega se plaše afrički slonovi, pa ih farmeri teraju time?', 'Pčela', 'pcele|kosnica'],
  ['Koja ptica godinama pamti lice čoveka koji joj je naudio?', 'Vrana', 'vrane|gavran'],
  ['Šta je zapravo „rog“ narvala?', 'Zub'],
  ['Koja ptica može da leti 10 meseci bez sletanja?', 'Čiopa', 'ciope'],
  ['Koje boje je „znoj“ nilskog konja?', 'Crvenkast', 'crven|crvena|crveno|narandzast|roze'],
  ['Šta pacovi rade kad ih golicaš?', 'Smeju se', 'smeh|smeju'],
  ['Koliko godina je trajao najduži napad štucanja?', '68'],
  ['Koliko dana je Rendi Gardner 1964. ostao budan?', '11'],
  ['Šta od Tomasa Edisona čuva muzej Henrija Forda u epruveti?', 'Poslednji dah', 'dah|izdisaj|vazduh'],
  ['Kako je Grejem Bel predlagao da se javlja na telefon?', 'Ahoj', 'ahoy'],
  ['Šta je patolog uzeo iz Ajnštajnovog tela bez dozvole?', 'Mozak'],
  ['Koju ponudu je Ajnštajn odbio 1952?', 'Da bude predsednik Izraela', 'predsednik izraela|predsednik'],
  ['Koji deo Galilejevog tela je izložen u muzeju u Firenci?', 'Srednji prst', 'prst'],
  ['Šta je Darvin radio sa čudnim životinjama koje je proučavao?', 'Jeo ih je', 'jeo|pojeo|jeo ih'],
  ['Koju životinju je Lord Bajron držao na fakultetu, jer su psi bili zabranjeni?', 'Medveda', 'medved'],
  ['Koju životinju je Salvador Dali šetao na povocu?', 'Mravojeda', 'mravojed'],
  ['U koju kuću slavnih je primljen Abraham Linkoln?', 'Rvačku', 'rvanje|rvacka|rvaca'],
  ['Šta je prvo prodato na eBay-u?', 'Pokvaren laserski pokazivač', 'laserski pokazivac|laser|pokazivac'],
  ['Šta je snimala prva veb-kamera na svetu?', 'Aparat za kafu', 'kafu|kafa|lonac za kafu|kafe aparat'],
  ['Šta je bila prva prava „buba“ (bag) u računaru?', 'Moljac', 'moljca|nocni leptir|leptir'],
  ['Šta znači skraćenica Wi-Fi?', 'Ništa', 'nista ne znaci'],
  ['Po kome je Bluetooth dobio ime?', 'Po vikinškom kralju', 'kralj|vikinski kralj|harald'],
  ['Kako se prvobitno zvao Instagram?', 'Burbn', 'burbon'],
  ['Koliko je dizajnerka dobila za Nike logo 1971. (u dolarima)?', '35'],
  ['Čime je prvobitno trebalo da se igra Gospodin Krompiroglavi?', 'Pravim krompirom', 'krompir|krompirom'],
  ['Šta je prvobitno trebalo da bude folija s mehurićima?', 'Tapete', 'tapeta'],
  ['Kao šta se prodavao kečap 1830-ih?', 'Kao lek', 'lek|lekovi|pilule'],
  ['Za šta je prvobitno izmišljena motorna testera?', 'Za porođaje', 'porodjaj|porodjaje|operacije'],
  ['Šta se otopilo inženjeru u džepu, pa je izmislio mikrotalasnu?', 'Čokoladica', 'cokolada'],
  ['U čemu je sahranjen čovek koji je izmislio pakovanje za Pringls?', 'U pakovanju Pringlsa', 'pringls|pringlsu|kutiji pringlsa'],
  ['Šta je Vrhovni sud SAD 1893. proglasio povrćem?', 'Paradajz'],
  ['Šta su Asteci koristili kao novac?', 'Zrna kakaoa', 'kakao|kakao zrna'],
  ['Šta jedna italijanska banka prima kao garanciju za kredit?', 'Parmezan', 'sir'],
  ['Koje boje su bile šargarepe pre nego što su postale narandžaste?', 'Ljubičaste', 'ljubicasta'],
  ['Kako se zvao kivi pre nego što su ga Novozelanđani preimenovali?', 'Kineski ogrozd', 'ogrozd'],
  ['U kom gradu je izmišljena Cezar salata?', 'U Tihuani', 'tihuana|meksiko'],
  ['Šta doslovno znači reč „avokado“ na jeziku Asteka?', 'Testis', 'testisi|jaja|muska jaja'],
  ['Šta je blago radioaktivno u svakoj piljarnici?', 'Banane', 'banana'],
  ['Koji orašasti plod može sam da se zapali u velikim gomilama?', 'Pistaći', 'pistac'],
  ['Kojoj biljnoj porodici pripada jabuka?', 'Ružama', 'ruza|ruze'],
  ['Šta ne možeš kad stisneš nos i zatvoriš usta?', 'Da pevušiš', 'pevusis|pevusiti|mumlas|zujis'],
  ['Koje boje je „crna kutija“ u avionu?', 'Narandžaste', 'narandzasta|oranz'],
  ['Koju životinju u Švajcarskoj ne smeš da držiš samu, bez društva?', 'Zamorca', 'zamorac|zamorce|morsko prase'],
  ['Šta se nosi na svetskom prvenstvu u Finskoj, a nagrada je pivo teško koliko ona?', 'Supruga', 'zena|zenu|suprugu'],
  ['Kako se zove grad u Turskoj koji deli ime sa superherojem?', 'Betmen', 'batman'],
  ['Sa kojim škotskim selom je pobratimljen američki gradić Boring (Dosadno)?', 'Dull', 'tupo|dal'],
  ['Koji grad je početkom 19. veka bio prestonica Portugala?', 'Rio de Žaneiro', 'rio'],
  ['Na čemu je izgrađena Venecija?', 'Na drvenim stubovima', 'stubovi|drvo|kolje|sipovi'],
  ['Na šta zapravo reaguje bik u koridi?', 'Na pokret', 'pokret|mahanje'],
  ['Koliko dugo pamti zlatna ribica?', 'Mesecima', 'meseci|nekoliko meseci'],
  ['Šta je kod psa jedinstveno, kao otisak prsta kod čoveka?', 'Otisak nosa', 'nos|njuska|otisak njuske'],
  ['Koliko strofa ima grčka himna?', '158'],
  ['Kako se prvobitno zvao Miki Maus?', 'Mortimer'],
  ['Kako se Ronald Mekdonald zove u Japanu?', 'Donald Mekdonald', 'donald'],
  ['Šta su stari Rimljani koristili za ispiranje usta?', 'Urin', 'mokraca|mokracu|piskiu'],
], en: [
  ['How many hearts does an octopus have?', '3'],
  ['What shape is wombat poop?', 'Cubes', 'cube|cubed|square|squares|cubic'],
  ['What is a group of owls called?', 'A parliament'],
  ['What is a group of crows called?', 'A murder'],
  ['What is a group of flamingos called?', 'A flamboyance'],
  ['What is a group of pugs called?', 'A grumble'],
  ['What is a group of rhinos called?', 'A crash'],
  ['What is a group of ferrets called?', 'A business'],
  ['What is a group of pandas called?', 'An embarrassment'],
  ['What is a group of ravens called?', 'An unkindness'],
  ['What is a baby puffin called?', 'A puffling'],
  ['What is a baby hedgehog called?', 'A hoglet'],
  ['What is a baby platypus called?', 'A puggle'],
  ['On which planet is a day longer than a year?', 'Venus'],
  ['What were the very first golf balls made of?', 'Wood', 'wooden'],
  ['Which bird can fly backwards?', 'The hummingbird', 'hummingbirds'],
  ['Which country has the most time zones, counting its overseas territories?', 'France'],
  ['What is the national animal of Scotland?', 'The unicorn'],
  ['How many eyes does a bee have?', '5'],
  ['What do many Japanese families traditionally eat at Christmas?', 'KFC', 'fried chicken|kentucky fried chicken|chicken'],
  ['How many minutes did the shortest war in history last?', 'About 40', '38|39|40|45'],
  ['What colour was the Statue of Liberty when it was unveiled?', 'Copper brown', 'copper|brown|bronze|reddish brown'],
  ['Which land animal has the biggest eyes?', 'The ostrich'],
  ['Botanically speaking, what kind of fruit is a banana?', 'A berry'],
  ['What is the dot over a lowercase i called?', 'A tittle'],
  ['What is the plastic tip on the end of a shoelace called?', 'An aglet'],
  ['What is the # symbol officially called?', 'An octothorpe'],
  ['What is the smell of rain on dry earth called?', 'Petrichor'],
  ['How many bones does a shark have?', '0', 'none|no bones'],
  ['What colour is the skin under a polar bear’s fur?', 'Black'],
  ['Which animal has fingerprints almost identical to human ones?', 'The koala', 'koalas'],
  ['In which country was Hawaiian pizza invented?', 'Canada'],
  ['Which letter does not appear in the name of any US state?', 'Q'],
  ['Cleopatra lived closer in time to the Moon landing than to the building of what?', 'The Great Pyramid', 'pyramids|the pyramids|pyramid'],
  ['What was the original name of Google?', 'BackRub', 'back rub'],
  ['Oxford University is older than which empire?', 'The Aztec Empire', 'aztecs|aztec'],
  ['What is the largest desert in the world?', 'Antarctica', 'antarctic'],
  ['How many time zones does China officially use?', '1'],
  ['Which animals did Australia fight — and lose to — in a 1932 “war”?', 'Emus', 'emu'],
  ['Which country has more pyramids than Egypt?', 'Sudan'],
  ['What did Peter the Great put a tax on in Russia?', 'Beards', 'beard'],
  ['What did ancient Egyptians shave off to mourn the death of their cat?', 'Their eyebrows', 'eyebrows|eyebrow'],
  ['Which animals mobbed Napoleon during a hunt organised for him?', 'Rabbits', 'rabbit|bunnies'],
  ['How many years was the Eiffel Tower supposed to stand before being taken down?', '20'],
  ['Which fruit could you rent in 18th-century England to show off at a party?', 'A pineapple', 'pineapples'],
  ['What did the London “knocker-up” Mary Smith shoot at windows to wake workers?', 'Dried peas', 'peas|a pea shooter|pea shooter'],
  ['What did Vikings, despite the cartoons, never wear?', 'Horned helmets', 'horns|helmets with horns'],
  ['How did athletes compete at the ancient Olympic Games?', 'Naked', 'nude|in the nude|nothing|without clothes'],
  ['Who wore high heels first?', 'Persian horsemen', 'men|soldiers|horsemen|persian soldiers|persian cavalry'],
  ['Where is the old London Bridge, sold in 1968, today?', 'In Arizona', 'arizona|america|usa|the usa'],
  ['Which country has a larger surface area than Pluto?', 'Russia'],
  ['Which country has more lakes than the rest of the world combined?', 'Canada'],
  ['Which country has the most islands in the world?', 'Sweden'],
  ['Which country drinks the most coffee per person?', 'Finland'],
  ['What is the largest country in the world without a single permanent river?', 'Saudi Arabia'],
  ['In which language can you use the cash machines in Vatican City?', 'Latin'],
  ['What did Queen Elizabeth II not need to travel abroad?', 'A passport', 'passport'],
  ['What is Big Ben, strictly speaking?', 'The bell', 'a bell|bell'],
  ['What did the Hollywood sign originally say?', 'Hollywoodland'],
  ['What does the car name Volvo mean in Latin?', 'I roll', 'roll|rolling'],
  ['What is Pepsi named after?', 'Indigestion', 'dyspepsia|pepsin|digestion'],
  ['Which country does Häagen-Dazs ice cream come from?', 'The USA', 'america|usa|united states|new york|the bronx'],
  ['A shortage of what led to the invention of Nutella?', 'Cocoa', 'chocolate|cacao'],
  ['In which country was Fanta invented?', 'Germany'],
  ['Who invented the ice lolly (Popsicle)?', 'An 11-year-old boy', 'a boy|a kid|a child|boy|kid'],
  ['Which country has an assault rifle on its flag?', 'Mozambique'],
  ['What was the first product ever scanned with a barcode?', 'Chewing gum', 'gum|wrigleys gum|a pack of gum'],
  ['Where was the first ever YouTube video filmed?', 'At the zoo', 'zoo|a zoo'],
  ['What did the first ever text message (1992) say?', 'Merry Christmas'],
  ['What did Nintendo make before video games?', 'Playing cards', 'cards'],
  ['What did Samsung sell when it started out?', 'Dried fish', 'fish'],
  ['What did Nokia make when it started out?', 'Paper'],
  ['What did Lamborghini build before sports cars?', 'Tractors', 'tractor'],
  ['What has Peugeot made since before cars — and still makes today?', 'Pepper mills', 'pepper grinders|pepper mill|mills'],
  ['Which company makes the most rubber tyres in the world?', 'Lego'],
  ['What was the first Kermit the Frog puppet made from?', 'His mum’s old coat', 'a coat|coat|old coat|an old coat'],
  ['What was Mario’s job before he became a plumber?', 'A carpenter', 'carpenter'],
  ['According to Sanrio, what is Hello Kitty actually?', 'A little girl', 'girl|a girl'],
  ['Who found the stolen football World Cup trophy in 1966?', 'A dog', 'dog|pickles'],
  ['What was the first basketball hoop?', 'A peach basket', 'basket|a basket|peach baskets'],
  ['Which sport did astronaut Alan Shepard play on the Moon?', 'Golf'],
  ['Which playground game was an Olympic sport until 1920?', 'Tug of war'],
  ['What does the Spanish national anthem not have?', 'Words', 'lyrics|no words|no lyrics'],
  ['What was the first song ever played in space?', 'Jingle Bells'],
  ['Which planet would float in a giant bath?', 'Saturn'],
  ['According to astronauts, what does Moon dust smell like?', 'Gunpowder', 'spent gunpowder'],
  ['What colour is a sunset on Mars?', 'Blue'],
  ['What were the first living things sent into space (1947)?', 'Fruit flies', 'flies'],
  ['What do astronauts eat instead of bread, so crumbs don’t fly around?', 'Tortillas', 'tortilla|wraps'],
  ['Which taste can cats not detect?', 'Sweet', 'sweetness|sugar'],
  ['What can an owl not move?', 'Its eyes', 'eyes|eyeballs'],
  ['What does a penguin give a female when courting her?', 'A pebble', 'pebble|a stone|stone|a rock'],
  ['What do sea otters do while sleeping so they don’t drift apart?', 'Hold hands', 'hold paws'],
  ['Where is a shrimp’s heart?', 'In its head', 'head'],
  ['What do crickets hear with?', 'Their legs', 'legs|knees|their knees'],
  ['Which big farm animal cannot vomit?', 'The horse', 'horses'],
  ['What are African elephants afraid of, so farmers use them as fences?', 'Bees', 'bee|beehives'],
  ['Which bird can remember the face of a person who wronged it for years?', 'The crow', 'crows'],
  ['What is a narwhal’s “horn” actually?', 'A tooth', 'tooth|tusk'],
  ['Which bird can stay in the air for 10 months without landing?', 'The common swift', 'swift|swifts'],
  ['What colour is a hippo’s “sweat”?', 'Red', 'reddish|orange|pink'],
  ['What do rats do when you tickle them?', 'Laugh', 'giggle'],
  ['How many years did the longest ever attack of hiccups last?', '68'],
  ['How many days did Randy Gardner stay awake in 1964?', '11'],
  ['What of Thomas Edison’s is kept in a test tube at the Henry Ford Museum?', 'His last breath', 'last breath|breath'],
  ['How did Alexander Graham Bell suggest answering the telephone?', 'Ahoy'],
  ['What did a pathologist take from Einstein’s body without permission?', 'His brain'],
  ['Which job did Einstein turn down in 1952?', 'President of Israel'],
  ['Which part of Galileo’s body is on display in a museum in Florence?', 'His middle finger', 'finger|middle finger'],
  ['What did Charles Darwin do with many of the exotic animals he studied?', 'Ate them', 'eat them|he ate them'],
  ['Which animal did Lord Byron keep at Cambridge because dogs were banned?', 'A bear', 'bear'],
  ['Which animal did Salvador Dalí take for walks on a lead?', 'An anteater', 'anteater'],
  ['Which Hall of Fame is Abraham Lincoln in?', 'Wrestling', 'the wrestling hall of fame'],
  ['What was the first item ever sold on eBay?', 'A broken laser pointer', 'laser pointer|a laser pointer'],
  ['What did the world’s first webcam watch?', 'A coffee pot', 'coffee|coffee machine|a coffee machine'],
  ['What was the first real computer “bug”?', 'A moth', 'moth'],
  ['What does Wi-Fi stand for?', 'Nothing'],
  ['Who is Bluetooth named after?', 'A Viking king', 'king|viking|harald|danish king'],
  ['What was Instagram originally called?', 'Burbn', 'bourbon'],
  ['How many dollars was the designer of the Nike swoosh paid in 1971?', '35'],
  ['What was Mr. Potato Head originally meant to be played with?', 'A real potato', 'potato|potatoes|real potatoes'],
  ['What was Play-Doh originally sold as?', 'Wallpaper cleaner'],
  ['What was ketchup sold as in the 1830s?', 'Medicine', 'a medicine|pills'],
  ['What was the chainsaw originally invented for?', 'Childbirth', 'giving birth|surgery'],
  ['What melted in an engineer’s pocket, leading to the microwave oven?', 'A chocolate bar', 'chocolate'],
  ['What is the inventor of the Pringles tube buried in?', 'A Pringles tube', 'pringles can|a pringles can|tube'],
  ['What did the US Supreme Court rule to be a vegetable in 1893?', 'The tomato', 'tomatoes'],
  ['Which food is stolen more than any other in the world?', 'Cheese'],
  ['What colour were carrots before they were orange?', 'Purple'],
  ['What were kiwi fruits called before New Zealand renamed them?', 'Chinese gooseberries', 'gooseberries|chinese gooseberry'],
  ['In which city was the Caesar salad invented?', 'Tijuana', 'mexico'],
  ['What does the Aztec word for “avocado” mean?', 'Testicle', 'testicles|balls'],
  ['Which fruit in every greengrocer’s is slightly radioactive?', 'Bananas', 'banana'],
  ['Which nut can burst into flames by itself when stored in huge piles?', 'Pistachios', 'pistachio'],
  ['Apples belong to the same plant family as which flower?', 'The rose', 'roses'],
  ['What can’t you do with your nose pinched and your mouth closed?', 'Hum', 'humming'],
  ['What colour is an aeroplane’s “black box”?', 'Orange'],
  ['Which pet is illegal to keep on its own in Switzerland?', 'A guinea pig', 'guinea pigs'],
  ['In a Finnish world championship, men race carrying what?', 'Their wives', 'wife|wives|a wife'],
  ['Which Turkish city shares its name with a superhero?', 'Batman'],
  ['The town of Boring, Oregon, is twinned with which Scottish village?', 'Dull'],
  ['Which city was the capital of Portugal in the early 1800s?', 'Rio de Janeiro', 'rio'],
  ['What is Venice built on?', 'Wooden piles', 'wood|stilts|wooden stilts|piles'],
  ['What does a bull in a bullfight actually react to?', 'Movement', 'the movement|motion'],
  ['How long can a goldfish remember things?', 'Months', 'several months|a few months'],
  ['What on a dog is as unique as a human fingerprint?', 'Its nose print', 'nose|nose print|noseprint'],
  ['How many verses does the Greek national anthem have?', '158'],
  ['What was Mickey Mouse almost called?', 'Mortimer'],
  ['What is Ronald McDonald called in Japan?', 'Donald McDonald', 'donald'],
  ['Which bird learned to tell Monet paintings from Picassos in an experiment?', 'The pigeon', 'pigeons'],
  ['What is Scooby-Doo’s full first name?', 'Scoobert'],
  ['Which word first appeared in print in a 1950 Dr. Seuss book?', 'Nerd'],
  ['Which is the only US state whose name has one syllable?', 'Maine'],
] });

export function start(ctx) {
  const rounds = randPick([3, 4, 4, 5]);
  const twists = pickTwists('liar', TWISTS, rounds);
  ctx.state.game = {
    id: 'liar', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds, step: 'intro',
    ids: [], question: '', truth: '', wrote: [], options: [], voted: [], votes: {}, result: null,
    _twists: twists.map((t) => t.id),
    _qs: pickQuestions(twists),
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

// Za svaku rundu pitanje koje odgovara njenom preokretu; ista pitanja se ne ponavljaju (pickFresh).
function pickQuestions(twists) {
  const list = QUESTIONS();
  const out = [];
  for (const t of twists) {
    const fits = FITS[t.id] ?? (() => true);
    let pool = list.filter((q) => fits(q) && !out.includes(q));
    if (!pool.length) pool = list.filter((q) => !out.includes(q));
    out.push(pickFresh(`liar:${getLang()}`, pool, 1, (q) => q[0])[0]);
  }
  return out;
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  const [question, truth, alts = ''] = g._qs[(g.round - 1) % g._qs.length];
  let tw = g._twists[g.round - 1] ?? 'classic';
  if (FITS[tw] && !FITS[tw]([question, truth])) tw = 'classic'; // pitanje ne odgovara (ne bi trebalo da se desi)
  const t = TWISTS.find((x) => x.id === tw);
  Object.assign(g, {
    question, truth: '', wrote: [], options: [], voted: [], funnied: [], votes: {}, funny: {}, result: null, step: 'write',
    tw, letter: tw === 'letter' ? shown(truth)[0] : null,
    _truth: truth, _alts: [truth, ...alts.split('|').filter(Boolean)], _lies: {}, _truthKey: null, _authors: {}, _votes: {}, _funny: {},
  });
  g.ids = ctx.activePlayers().map((p) => p.id);
  const ms = writeMs(t);
  startTimer(ctx, g, ms);
  ctx.sound('go');
  ctx.broadcast();
  ctx.after(ms, () => startVote(ctx, g.round));
}

const live = (ctx, ids) => ids.filter((id) => ctx.player(id)?.connected);

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from)) return;

  if (type === 'lie' && g.step === 'write') {
    const text = String(payload.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!shown(text) || !keyOf(text)) {
      ctx.sendTo(from, 'liar-bad', { nonce: g.nonce, round: g.round, why: 'empty' });
      return;
    }
    const broke = ruleError(g, text);
    if (broke) {
      ctx.sendTo(from, 'liar-bad', { nonce: g.nonce, round: g.round, why: broke });
      return;
    }
    if (tooTrue(text, g._alts)) {
      ctx.sendTo(from, 'liar-bad', { nonce: g.nonce, round: g.round, why: 'truth' });
      return;
    }
    g._lies[from] = text;
    if (!g.wrote.includes(from)) g.wrote.push(from);
    ctx.sound('pass');
    if (live(ctx, g.ids).every((id) => g.wrote.includes(id))) startVote(ctx, g.round);
    else ctx.broadcast();
    return;
  }

  // Telefon (npr. posle osvežavanja) ne zna koji su odgovori njegovi — pita.
  if (type === 'mine' && g.step === 'vote') {
    ctx.sendTo(from, 'liar-mine', { nonce: g.nonce, round: g.round, keys: mineOf(g, from) });
    return;
  }

  if (type === 'vote' && g.step === 'vote' && !(Object.hasOwn(g._votes, from))) {
    const option = g.options.find((o) => o.key === payload.key);
    if (!option) return;
    if ((g._authors[option.key] ?? []).includes(from)) {
      ctx.sendTo(from, 'liar-mine', { nonce: g.nonce, round: g.round, keys: mineOf(g, from), own: true });
      return;
    }
    g._votes[from] = option.key;
    g.voted.push(from);
    ctx.sound('tap');
    if (allVoted(ctx, g)) reveal(ctx, g.round);
    else ctx.broadcast();
    return;
  }

  // 😂 Najsmešnija laž (posle glasanja za istinu): bilo koji odgovor osim svog, ili „preskoči“.
  if (type === 'funny' && g.step === 'vote' && g.tw === 'funny' && (Object.hasOwn(g._votes, from)) && !(Object.hasOwn(g._funny, from))) {
    const option = payload.key ? g.options.find((o) => o.key === payload.key) : null;
    if (payload.key && !option) return;
    if (option && (g._authors[option.key] ?? []).includes(from)) {
      ctx.sendTo(from, 'liar-mine', { nonce: g.nonce, round: g.round, keys: mineOf(g, from), ownFunny: true });
      return;
    }
    g._funny[from] = option?.key ?? null;
    g.funnied.push(from);
    ctx.sound('pass');
    if (allVoted(ctx, g)) reveal(ctx, g.round);
    else ctx.broadcast();
  }
}

const allVoted = (ctx, g) => live(ctx, g.ids).every((id) => Object.hasOwn(g._votes, id) && (g.tw !== 'funny' || Object.hasOwn(g._funny, id)));

const mineOf = (g, id) => Object.keys(g._authors).filter((k) => g._authors[k].includes(id));
const randKey = (taken) => {
  let k;
  do k = Math.random().toString(36).slice(2, 6); while (taken.has(k));
  taken.add(k);
  return k;
};

function startVote(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'write') return;
  ctx.clearTimers();
  // Niko nije slagao → nema glasanja (inače bi svi dobili poene za istinu bez muke).
  if (!Object.keys(g._lies).length) {
    stopTimer(g);
    g.truth = shown(g._truth);
    g.result = { gained: {}, empty: true };
    g.step = 'reveal';
    ctx.sound('fake');
    ctx.broadcast();
    ctx.after(6000, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
    return;
  }
  // Iste (ili skoro iste) laži se spajaju u jedan odgovor sa više autora.
  const groups = [];
  for (const [id, text] of Object.entries(g._lies)) {
    const k = keyOf(text);
    const same = groups.find((x) => x.k === k || sameAnswer(x.k, k));
    if (same) same.authors.push(id);
    else groups.push({ k, text, authors: [id] });
  }
  const taken = new Set();
  const options = groups.map((x) => ({ key: randKey(taken), text: shown(x.text), authors: x.authors }));
  const truth = { key: randKey(taken), text: shown(g._truth), authors: [] };
  options.push(truth);
  g._truthKey = truth.key;
  g._authors = Object.fromEntries(options.map((o) => [o.key, o.authors]));
  g.options = shuffle(options).map(({ key, text }) => ({ key, text })); // javno: samo tekst, bez autora
  g.step = 'vote';
  const ms = voteMs(twistOf(g));
  startTimer(ctx, g, ms);
  ctx.sound('fake');
  ctx.broadcast();
  ctx.after(ms, () => reveal(ctx, round));
}

function reveal(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'vote') return;
  ctx.clearTimers();
  stopTimer(g);
  const gained = {};
  const add = (id, n) => { gained[id] = (gained[id] ?? 0) + n; };
  const fooled = g.tw === 'master' ? 2 : FOOLED;
  for (const [voter, key] of Object.entries(g._votes)) {
    if (key === g._truthKey) add(voter, TRUTH);
    else for (const author of g._authors[key] ?? []) add(author, fooled);
  }
  // 😂 Najsmešnija laž: odgovor sa najviše glasova (ako je laž) — autori +1.
  const funny = {};
  for (const key of Object.values(g._funny)) if (key) funny[key] = (funny[key] ?? 0) + 1;
  const most = Math.max(0, ...Object.values(funny));
  const funniest = most ? Object.keys(funny).filter((k) => funny[k] === most && k !== g._truthKey) : [];
  for (const k of funniest) for (const author of g._authors[k] ?? []) add(author, 1);
  for (const [id, pts] of Object.entries(gained)) {
    const p = ctx.player(id);
    if (p) p.score += pts;
  }
  // Sad sve postaje javno.
  g.options = g.options.map((o) => ({ ...o, truth: o.key === g._truthKey, authors: g._authors[o.key] ?? [], funny: funny[o.key] ?? 0, funniest: funniest.includes(o.key) }));
  g.votes = { ...g._votes };
  g.truth = shown(g._truth);
  // Pečati padaju jedan po jedan (laži redom, istina poslednja) — uz tik za svaku laž i zvuk za istinu.
  const n = g.options.length;
  const step = stampStep(n);
  g.result = { gained, step: Math.round(step * ctx.speed), ms: Math.round((STAMP_AT + (n - 1) * step + 700) * ctx.speed) };
  g.step = 'reveal';
  ctx.sound('end');
  for (let k = 0; k < n - 1; k++) ctx.after(STAMP_AT + k * step, () => ctx.sound('tick'));
  ctx.after(STAMP_AT + (n - 1) * step, () => ctx.sound('cash'));
  ctx.broadcast();
  ctx.after(9000, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Otkrivanje: prvi pečat posle STAMP_AT, pa po jedan na svakih stampStep(n) ms (sa mnogo odgovora brže).
const STAMP_AT = 900;
const stampStep = (n) => Math.min(700, Math.round(4200 / Math.max(1, n)));

// 🔤 Slovo kojim počinje istina (preokret „Prvo slovo“).
const letterTag = (g) => (g.letter ? `<div class="liar-letter" data-key="lt-${g.nonce}-${g.round}">${L('Istina počinje slovom', 'The truth starts with')} <b>${esc(g.letter.toUpperCase())}</b></div>` : '');

// Zlatni pečat za istinu: rozeta + „ISTINA“ + varnice.
const truthSeal = () => `<span class="liar-seal">${sparks(12)}${sealArt()}${stamp(L('ISTINA', 'TRUTH'), 'gold')}</span>`;

const nobodyLied = () => `😇 ${L('Niko nije slagao — nema glasanja.', 'Nobody lied — no vote this time.')}`;
// Tekst koji je upisao igrač, skraćen za spisak „posle runde“.
const cut = (text, n = 40) => { const ch = [...String(text ?? '')]; return ch.length > n ? `${ch.slice(0, n - 1).join('').trimEnd()}…` : ch.join(''); };

// Spisak „posle runde“ na telefonu čeka da prođe otkrivanje na ekranu (isto kašnjenje kao blok rezultata).
export const roundDelay = (g) => g.result?.ms ?? 0;
// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'write' ? g.ids.filter((id) => !g.wrote.includes(id)) : g.step === 'vote' ? g.ids.filter((id) => !g.voted.includes(id)) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Isto što TV pokazuje na karticama: da li je pogodio/la istinu (ili čijoj laži je poverovao/la), koga je prevario/la i čime.
// Laž (jedino što može biti dugačko) ide na kraj — ako opis ne stane u dva reda, odseče se samo njen rep.
export function roundNote(g, p, players) {
  if (!g.ids?.includes(p.id)) return '';
  if (g.result?.empty) return `😇 ${L('bez laži', 'no lie')}`;
  const options = g.options ?? [];
  const votes = g.votes ?? {};
  const faces = (ids) => (ids ?? []).map((id) => esc(P(players ?? [], id)?.avatar ?? '')).join('');
  const picked = options.find((o) => o.key === votes[p.id]);
  const lie = options.find((o) => !o.truth && o.authors?.includes(p.id));
  const parts = [];
  if (picked) parts.push(picked.truth ? `🎯 ${L('pogodio/la', 'spotted it')}` : `🙈 ${L('poverovao/la', 'believed')} ${faces(picked.authors)}`.trim());
  if (lie) {
    const fooled = faces(Object.keys(votes).filter((id) => votes[id] === lie.key));
    const how = [fooled ? `${L('prevario/la', 'fooled')} ${fooled}` : '', lie.funny ? `😂×${Number(lie.funny) || 0}` : ''].filter(Boolean).join(' · ');
    const text = esc(cut(lie.text));
    parts.push(`🤥 ${how ? `${how}: ` : ''}${L(`„${text}“`, `“${text}”`)}`);
  }
  return parts.join(' · ') || `💤 ${L('bez laži i glasa', 'no lie, no vote')}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(hero(), L(`${g.rounds} pitanja · ne govori naglas šta si napisao/la 🤫 · pazi na preokrete 🌀`, `${g.rounds} questions · don’t say out loud what you wrote 🤫 · watch out for twists 🌀`));
  const t = twistOf(g);
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>${twistBadge(t, g.step === 'write')}`;
  const q = `<h1 class="big-question">${esc(g.question)}</h1>${letterTag(g)}`;

  if (g.step === 'write') {
    const done = g.wrote.length;
    return `
      <section data-twist="${g.tw ?? 'classic'}" class="talk-live">${label}
        <div class="liar-slot"><div class="liar-pin" data-key="n${done}">${liarArt({ grow: done / Math.max(1, g.ids.length), from: Math.max(0, done - 1) / Math.max(1, g.ids.length) })}</div></div>
        ${q}
        <p class="rules">${L('Na telefonu napiši <b>uverljivu laž</b> · napisalo', 'Write a <b>believable lie</b> on your phone · written')}: <b>${done}/${g.ids.length}</b></p>
        ${timerHost(g)}
        <ul class="player-row">${g.ids.map((id) => `<li class="player-chip ${g.wrote.includes(id) ? 'cashed' : ''}"><span class="avatar">${P(players, id)?.avatar}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span><span>${g.wrote.includes(id) ? '✍️' : '🤔'}</span></li>`).join('')}</ul>
      </section>`;
  }

  if (g.step === 'vote') {
    return `
      <section data-twist="${g.tw ?? 'classic'}" class="talk-live">${label}${q}
        <ol class="answer-list liar-options deal">${g.options.map((o, i) => `<li style="--tilt:${((i * 7) % 5) - 2}deg">${esc(o.text)}</li>`).join('')}</ol>
        ${timerHost(g)}
        <p class="muted">${L('Glasajte na telefonu: šta je istina? · glasalo', 'Vote on your phone: what is the truth? · voted')} ${g.voted.length}/${g.ids.length}${g.tw === 'funny' ? ` · 😂 ${g.funnied.length}/${g.ids.length}` : ''}</p>
      </section>`;
  }

  if (g.result?.empty) {
    return `
      <section data-twist="${g.tw ?? 'classic'}" class="talk-live">${label}${q}
        <div class="liar-nobody">${nobodyLied()}</div>
        <ol class="answer-list reveal liar-options" style="--step:0ms; --at0:500ms"><li class="truth" style="--k:0"><span class="answer-text"><i class="liar-mark">✅</i> ${esc(g.truth)}</span>${truthSeal()}</li></ol>
      </section>`;
  }

  // otkrivanje
  // Glasovi prvo slete na kartice kao žetoni; pa pečati redom: laži (iskoči autor), istina poslednja (zlatni pečat).
  const votersOf = (key) => Object.entries(g.votes).filter(([, k]) => k === key).map(([id]) => P(players, id)?.avatar ?? '');
  let lieNo = 0;
  let chipNo = 0;
  const lies = g.options.filter((o) => !o.truth).length;
  return `
    <section data-twist="${g.tw ?? 'classic'}" class="talk-live liar-reveal" style="--late:${g.result.ms ?? 0}ms">${label}${q}
      <ol class="answer-list reveal liar-options" style="--step:${g.result.step ?? 600}ms; --at0:${Math.round(STAMP_AT * ctx.speed)}ms">${g.options.map((o, i) => `
        <li class="${o.truth ? 'truth' : 'lie'}" style="--k:${o.truth ? lies : lieNo++}; --tilt:${((i * 7) % 5) - 2}deg">
          <span class="answer-text"><i class="liar-mark">${o.truth ? '✅' : '🤥'}</i> ${esc(o.text)}</span>
          <span class="answer-meta">${o.truth ? '' : `<span class="liar-author">${L('laž', 'lie')}: ${o.authors.map((a) => `${P(players, a)?.avatar ?? ''} ${esc(P(players, a)?.name ?? '')}`).join(', ')}</span>`}
          ${votersOf(o.key).length ? `<span class="liar-voters"><span class="liar-vlabel">${o.truth ? L('pogodili', 'spotted') : L('poverovali', 'fooled')}:</span> ${votersOf(o.key).map((a) => `<span class="liar-chip" style="--j:${chipNo++}">${a}</span>`).join('')}</span>` : ''}${o.funny ? ` <span class="liar-funny ${o.funniest ? 'top' : ''}">😂×${o.funny}${o.funniest ? ' +1' : ''}</span>` : ''}</span>
          ${o.truth ? truthSeal() : stamp(L('LAŽ', 'LIE'), 'red')}
        </li>`).join('')}</ol>
      <div class="scoreboard">${g.ids.map((id) => `<span class="score-chip">${P(players, id)?.avatar} ${esc(P(players, id)?.name ?? '')} <b>+${g.result.gained[id] ?? 0}</b></span>`).join('')}</div>
    </section>`;
}

export function onPrivate(pc, type, payload) {
  const g = pc.state.game;
  if (!g || payload.nonce !== g.nonce || payload.round !== g.round) return;
  const key = `${payload.nonce}:${payload.round}`;
  if (type === 'liar-bad') {
    pc.local.badLie = { key, why: payload.why };
    pc.local.sentLie = null; // odbijeno — vrati polje za novu laž
    pc.render();
  }
  if (type === 'liar-mine') {
    pc.local.mine = { key, keys: payload.keys ?? [] };
    if (payload.own) { pc.local.voted = null; pc.local.ownWarn = key; }
    if (payload.ownFunny) pc.local.funny = null;
    pc.render();
  }
}

const waiting = (icon, title, body, extra = '') => `
  <section class="tap-zone intro"><div class="huge">${icon}</div><h2>${title}</h2>${body}${extra}${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  if (g.step === 'intro') return introPhone(hero(), L('Pazi da tvoja laž zvuči kao istina 😏', 'Make your lie sound like the truth 😏'));
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.draft = {}; local.sentLie = null; local.voted = null; local.funny = null; }
  const badge = twistBadge(twistOf(g));
  if (!g.ids.includes(id)) return waiting('👀', L('Gledaš ovu rundu', 'You’re watching this round'), `<p class="muted">${esc(g.question)}</p>`);

  if (g.step === 'write') {
    if (g.wrote.includes(id) || local.sentLie) {
      return waiting(`<span class="liar-mini">${liarArt({ grow: 0.6 })}</span>`, L('Tvoja laž:', 'Your lie:'), `<p class="penalty-text">${esc(local.sentLie ?? '…')}</p><p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>`, timerPhone(g, local));
    }
    const bad = local.badLie?.key === key ? local.badLie.why : null;
    const why = {
      truth: L('To je (skoro) tačan odgovor! 😅 Smisli laž.', 'That’s (nearly) the real answer! 😅 Make up a lie.'),
      empty: L('Napiši rečima ili brojem 🙂', 'Use words or numbers 🙂'),
      long: L('Najviše 2 reči! ✂️', '2 words max! ✂️'),
      letter: L(`Laž mora da počne slovom ${(g.letter ?? '').toUpperCase()} 🔤`, `Your lie must start with ${(g.letter ?? '').toUpperCase()} 🔤`),
      number: L('U laži mora biti broj 🔢', 'Your lie needs a number 🔢'),
    };
    const warn = bad && why[bad] ? `<p class="error">${why[bad]}</p>` : '';
    return `
      <section class="tap-zone talk-phone">
        ${badge}
        <p class="muted">${L('Pitanje:', 'Question:')}</p>
        <h2>${esc(g.question)}</h2>${letterTag(g)}
        ${timerPhone(g, local)}
        ${warn}
        ${textForm(local, { name: 'g-lie', placeholder: L('Tvoja uverljiva laž…', 'Your believable lie…'), button: L('Pošalji 🤥', 'Send 🤥'), max: 60 })}
      </section>`;
  }

  if (g.step === 'vote') {
    const votedTruth = g.voted.includes(id) || local.voted === key;
    // 😂 Drugi korak: najsmešnija laž (bilo koji odgovor osim svog).
    if (votedTruth && g.tw === 'funny' && !g.funnied?.includes(id) && local.funny !== key) {
      const mine = local.mine?.key === key ? local.mine.keys : [];
      if (local.mine?.key !== key && local.askedMine !== key) { local.askedMine = key; pc.send('mine', { nonce: g.nonce, round: g.round }); }
      return `
      <section class="tap-zone talk-phone">
        ${badge}
        <h2>${L('A najsmešnija laž?', 'And the funniest lie?')} 😂</h2>
        ${timerPhone(g, local)}
        ${choiceButtons(g.options.filter((o) => !mine.includes(o.key)).map((o) => ({ value: o.key, label: esc(o.text) })), 'funny')}
        <button class="btn" data-g="funny" data-v="">${L('Preskoči', 'Skip')}</button>
      </section>`;
    }
    if (votedTruth) {
      return waiting('🗳️', L('Glasao/la si', 'Vote sent'), `<p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>`, timerPhone(g, local));
    }
    const mine = local.mine?.key === key ? local.mine.keys : null;
    if (!mine && local.askedMine !== key) { local.askedMine = key; pc.send('mine', { nonce: g.nonce, round: g.round }); }
    const options = g.options.filter((o) => !mine?.includes(o.key));
    return `
      <section class="tap-zone talk-phone">
        ${badge}
        <h2>${L('Šta je istina?', 'What is the truth?')}</h2>
        <p class="muted">${esc(g.question)}</p>
        ${local.ownWarn === key ? `<p class="error">${L('To je tvoja laž 😄 Izaberi drugo.', 'That’s your own lie 😄 Pick another.')}</p>` : ''}
        ${timerPhone(g, local)}
        ${choiceButtons(options.map((o) => ({ value: o.key, label: esc(o.text) })), 'vote')}
      </section>`;
  }

  const pts = g.result?.gained?.[id] ?? 0;
  const mine = g.votes?.[id];
  const right = mine && g.options.find((o) => o.key === mine)?.truth;
  return `
    <section class="tap-zone result liar-result">
${pc.state.online ? `<div class="b2-wait" aria-hidden="true" style="--late:${g.result?.ms ?? 0}ms; --since:${since(local, 'liar-res', key)}"><i>🥁</i><span>${L('Ko je koga prevario…?', 'Who fooled whom…?')}</span></div>` : ''}
      <div class="b2-late" style="--late:${g.result?.ms ?? 0}ms; --since:${since(local, 'liar-res', key)}">
        <div class="huge">${right ? '🎯' : pts ? '😈' : '🙈'}</div>
        <h2>${L('Istina', 'Truth')}: ${esc(g.truth)}</h2>
        <div class="liar-seal phone">${sealArt()}${stamp(L('ISTINA', 'TRUTH'), 'gold')}</div>
        <p class="pts-big">+${pts}</p>
        ${pc.state.online && g.result?.empty ? `<p class="muted">${nobodyLied()}</p>` : ''}
      </div>
    </section>`;
}

export function playerSubmit(pc, form) {
  const g = pc.state.game;
  if (form.dataset.form !== 'g-lie' || g.step !== 'write') return;
  const text = takeDraft(pc.local, 'g-lie').trim();
  if (!text) return;
  const why = !shown(text) || !keyOf(text) ? 'empty' : ruleError(g, text);
  if (why) { pc.local.badLie = { key: `${g.nonce}:${g.round}`, why }; pc.render(); return; }
  pc.local.sentLie = text;
  pc.send('lie', { nonce: g.nonce, round: g.round, text });
  pc.render();
}

export function playerTap(pc, event) {
  const g = pc.state.game;
  const fun = event?.target?.closest?.('[data-g="funny"]');
  if (fun && g.step === 'vote') {
    pc.local.funny = `${g.nonce}:${g.round}`;
    pc.send('funny', { nonce: g.nonce, round: g.round, key: fun.dataset.v || null });
    pc.render();
    return;
  }
  const btn = event?.target?.closest?.('[data-g="vote"]');
  if (!btn || g.step !== 'vote') return;
  pc.local.voted = `${g.nonce}:${g.round}`;
  pc.send('vote', { nonce: g.nonce, round: g.round, key: btn.dataset.v });
  pc.render();
}
