// 🎯 Najbliži
// Pitanje čiji je odgovor broj. Svako upiše procenu, a TV ih postavi na brojevnu liniju
// zajedno sa tačnim odgovorom. Najbliži +3, drugi +2, treći +1.
// Pitanja sa odgovorima i procene su tajni (`_qs`, `_answer`, `_guesses`) do otkrivanja.
import { esc } from '../ui.js';
import { L, byLang, fmtNum, getLang } from '../i18n.js';
import { P, intro, introPhone, pickFresh, pickTwists, randPick, randStep, reactBar, resultsAttrs, REVEAL_STEP, revealSound, since, startTimer, stopTimer, takeDraft, textForm, timerHost, timerPhone, twistBadge } from './common.js';
import { burstBack, sparks } from '../art/bfx.js';
import { dartArt, flagArt, targetArt } from '../art/closest.js';

export const meta = {
  id: 'closest',
  get name() { return L('Najbliži', 'Closest'); },
  emoji: '🎯',
  get rules() { return L('Pitanje — odgovor je <b>broj</b>. Upiši procenu. Najbliži tačnom <b>+3</b>, drugi <b>+2</b>, treći <b>+1</b>.', 'The answer is a <b>number</b>. Type your guess. Closest gets <b>+3</b>, second <b>+2</b>, third <b>+1</b>.'); },
};

// Crtež umesto emotikona na uvodnom ekranu (TV i telefon).
const hero = () => ({ ...meta, emoji: `<span class="intro-art ia-closest">${targetArt()}<i class="dart">${dartArt()}</i></span>` });

const POINTS = [3, 2, 1];

// 🌀 Preokreti (vidi pickTwists u common.js). Prvi je „klasika“.
const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🎯', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'under', emoji: '📉', get name() { return L('Ne prelazi!', 'Don’t go over!'); }, get hint() { return L('Pobeđuje najbliži ISPOD tačnog broja — preko = 0', 'Closest WITHOUT going over wins — over = 0'); } },
  { id: 'double', emoji: '💰', get name() { return L('Dupli poeni', 'Double points'); }, get hint() { return L('Ova runda nosi duplo: +6 · +4 · +2', 'This round counts double: +6 · +4 · +2'); } },
  { id: 'range', emoji: '↔️', get name() { return L('Opseg', 'Range'); }, get hint() { return L('Upiši OD–DO · najuži opseg u kom je tačan broj pobeđuje · opseg širi od samog broja ne važi', 'Give a FROM–TO range · the narrowest one containing the answer wins · a range wider than the answer itself doesn’t count'); } },
  { id: 'zone', emoji: '🟢', get name() { return L('Zona', 'The zone'); }, get hint() { return L('Do 10% od tačnog +3 · do 25% +1 — mogu svi!', 'Within 10% +3 · within 25% +1 — everyone can score!'); } },
  { id: 'fast', emoji: '⚡', get name() { return L('Brzo!', 'Quick!'); }, get hint() { return L('Samo 12 sekundi — po osećaju!', 'Only 12 seconds — go with your gut!'); } },
  { id: 'hint', emoji: '🔍', get name() { return L('Trag', 'Clue'); }, get hint() { return L('Znaš koliko cifara ima tačan odgovor', 'You know how many digits the answer has'); } },
  { id: 'crowd', emoji: '👥', get name() { return L('Pobedi gomilu', 'Beat the crowd'); }, get hint() { return L('Bliži od PROSEKA svih procena +2 · najbliži još +1', 'Closer than the AVERAGE guess +2 · closest gets +1 more'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g?.tw) ?? TWISTS[0];
const guessMs = (tw) => (tw === 'fast' ? 12 : tw === 'range' ? randStep(35, 45, 5) : randStep(20, 35, 5)) * 1000;
// Samo proverene vrednosti.
const QUESTIONS_SR = [
  // --- LUDNICA: pitanja koja niko ne zna napamet ---
  // Jugo, ćevapi i naše gluposti
  ['Koliko konjskih snaga ima Jugo 45?', 45],
  ['Koliko kubika ima motor Juga 45?', 903],
  ['Koliko različitih kombinacija postoji u Lotu 7 od 39?', 15380937],
  ['Koliko poslanika sedi u Skupštini Srbije?', 250],
  ['Koliko gradskih opština ima Beograd?', 17],
  ['Koliko epizoda ima serija „Vruć vetar“?', 10],
  ['Koliko kilometara ima autoputem od Beograda do Niša, otprilike?', 237],
  // Životinje, ali one čudne stvari
  ['Koliko očiju ima većina paukova?', 8],
  ['Koliko komora ima kravlji želudac?', 4],
  ['Koliko kostiju ima vrat žirafe?', 7],
  ['Koliko zuba ima odrastao pas?', 42],
  ['Koliko zuba ima odrasla mačka?', 30],
  ['Koliko prstiju ukupno ima mačka (na sve četiri šape)?', 18],
  ['Koliko krakova ima lignja (sa dva duga pipka)?', 10],
  ['Koliko nogu ima jastog (sa kleštima)?', 10],
  ['Koliko očnih kapaka ima kamila na svakom oku?', 3],
  ['Koliko km/h može da trči noj, otprilike?', 70],
  ['Koliko kilograma je težak odrastao mužjak afričkog slona, otprilike?', 6000],
  ['Koliko sati dnevno prespava mačka, otprilike?', 15],
  ['Koliko dana živi kućna muva, otprilike?', 28],
  ['Koliko puta u sekundi kolibri zamahne krilima, otprilike?', 50],
  ['Koliko semenki ima na jednoj jagodi, otprilike?', 200],
  // Telo
  ['Koliko kostiju ima ljudsko stopalo?', 26],
  ['Koliko kostiju ima beba kad se rodi, otprilike?', 300],
  ['Koliko litara krvi ima odrastao čovek, otprilike?', 5],
  ['Koliko metara je dugačko tanko crevo odraslog čoveka, otprilike?', 6],
  ['Koliko dlaka ima na glavi prosečan čovek, otprilike?', 100000],
  ['Koliko puta u minuti čovek trepne, otprilike?', 15],
  ['Koliko kalorija ima u kilogramu sala, otprilike?', 7700],
  // Rekordi i ludaci
  ['Koliko godina je živela najstarija osoba ikad (Žana Kalman)?', 122],
  ['Koliko dece je rodila žena sa najviše dece ikad (po Ginisu)?', 69],
  ['Koliko kilograma je imao najteži čovek ikad?', 635],
  ['Koliko centimetara je bio visok najniži odrastao čovek ikad, otprilike?', 55],
  ['Koliko hot-dogova je Džoi Česnat pojeo za 10 minuta (rekord iz 2021)?', 76],
  ['Koliko minuta je svetski rekord u zadržavanju daha (Budimir Šobat, 2021)?', 24],
  ['Koliko sati je trajao najduži poljubac na svetu (Tajland, 2013)?', 58],
  ['Koliko decimala broja pi je napamet izgovorio rekorder (2015)?', 70000],
  ['Koliko centimetara je svetski rekord u skoku uvis (Sotomajor)?', 245],
  ['Koliko centimetara je svetski rekord u skoku udalj (Pauel)?', 895],
  ['Koliko km/h je išao najbrži zvanično izmeren servis u tenisu (Izner)?', 253],
  ['Koliko stepenika ima trka uz Empajer Stejt Bilding?', 1576],
  // Sport, ali cepidlačenje
  ['Koliko centimetara je širok fudbalski gol?', 732],
  ['Koliko centimetara je visok fudbalski gol?', 244],
  ['Koliko centimetara je visoka teniska mreža na sredini, otprilike?', 91],
  ['Koliko grama je teška teniska loptica, otprilike?', 58],
  ['Koliko rupica ima loptica za golf (najčešće)?', 336],
  ['Koliko čunjeva se ruši u boulingu?', 10],
  ['Koliko kugli ima na stolu za bilijar „osmicu“, sa belom?', 16],
  ['Koliko polja sa brojevima ima tabla za pikado?', 20],
  ['Koliko igrača jednog tima je u vodi u vaterpolu (sa golmanom)?', 7],
  // Igre i kocka
  ['Koliki je zbir svih brojeva na ruletu?', 666],
  ['Koliko polja ima evropski rulet (sa nulom)?', 37],
  ['Koliko tačkica ukupno ima komplet domina (do dupla šest)?', 168],
  ['Koliko figura ima na šahovskoj tabli na početku partije?', 32],
  ['Koliko kvadrata svih veličina ima na šahovskoj tabli?', 204],
  ['Koliko pokemona ima prva generacija?', 151],
  // Tehnika
  ['Koliko sekundi traje prvi video ikad postavljen na Jutjub?', 19],
  ['Koliko znakova staje u jedan SMS?', 160],
  ['Koliko kilobajta staje na disketu od 3,5 inča?', 1440],
  ['Koliko tastera ima standardna tastatura?', 104],
  ['Koliko pesama je obećavao prvi iPod „u džepu“?', 1000],
  ['Koliko grama šećera ima u litri koka-kole?', 106],
  // Filmovi i bajke
  ['Koliko zvaničnih filmova o Džejmsu Bondu postoji (do 2021)?', 25],
  ['Koliko filmova ima glavni serijal „Brzi i žestoki“ (do 2023)?', 10],
  ['Koliko epizoda ima glavna saga „Ratovi zvezda“?', 9],
  ['Koliko „Roki“ filmova postoji (bez „Krida“)?', 6],
  ['Koliko godina je spavala Uspavana lepotica?', 100],
  ['Koliko crnih dirki ima klavir?', 36],
  // Neverovatno, ali tačno
  ['Koliko kilograma je teško srce plavog kita, otprilike?', 180],
  ['Koliko godina je imala najstarija poznata grenlandska ajkula (najmanje, po proceni naučnika)?', 272],
  ['Koliko nogu ima stonoga sa najviše nogu ikad pronađena (2021)?', 1306],
  ['Koliko puta je Britni Galivan presavila jedan list papira napola (svetski rekord)?', 12],
  ['Koliko puta je čuvara parka Roja Salivana udario grom (i preživeo)?', 7],
  ['Koliko izlazaka Sunca vide astronauti na Međunarodnoj svemirskoj stanici za 24 sata?', 16],
  ['Koliko tona boje se potroši svaki put kad se farba Ajfelov toranj?', 60],
  ['Koliko zakivaka drži Ajfelov toranj, otprilike?', 2500000],
  ['Na koliko načina može da se spoji šest običnih Lego kockica 2×4?', 915103765],
  ['Koliko kockica ima u igri Dženga?', 54],
  ['Koliko kućica ima u standardnom Monopolu?', 32],
  ['Koliko sekundi traje rekordni let kokoške?', 13],
  ['Na kojoj visini (u metrima) se lešinar sudario sa avionom 1973?', 11300],
  ['Koliko čamaca za spasavanje je imao Titanik?', 20],
  ['Koliko minuta je Titaniku trebalo da potone posle udara u santu, otprilike?', 160],
  ['Koliko sekundi je trajao prvi let braće Rajt?', 12],
  ['Za koliko dana je izgrađen Empajer Stejt Bilding, otprilike?', 410],
  ['Koliko kamenih kipova (moai) ima na Uskršnjem ostrvu, otprilike?', 900],
  ['Koliko kineskih terakota ratnika je pronađeno, otprilike?', 8000],
  ['Koliko sopstvenih golova je dao jedan tim sa Madagaskara 2002, u znak protesta?', 149],
  ['Koliko grama zlata mora da ima olimpijska zlatna medalja (najmanje)?', 6],
  ['Koliko litara mleka treba za kilogram tvrdog sira, otprilike?', 10],
  ['Koliko jaja godišnje snese moderna kokoška nosilja, otprilike?', 300],
  ['Koliko Big Mekova je Don Gorski pojeo do maja 2018?', 30000],
  ['Koliko reči prosečan čovek izgovori dnevno, otprilike?', 16000],
  ['Koliko minuta su Armstrong i Oldrin šetali po Mesecu, otprilike?', 151],
  ['Koliko traje jedan dan (jedan okret oko sebe) na Veneri, u zemaljskim danima?', 243],
  ['Koliko stepeni Celzijusa je vrela munja, otprilike?', 30000],
  ['Koliko kilometara na čas leti Međunarodna svemirska stanica, otprilike?', 28000],
  ['Koliko litara vode ima olimpijski bazen, otprilike?', 2500000],
  ['Koliko jezera ima Finska, otprilike?', 188000],
  ['Koliko nula ima gugol?', 100],
  // --- ostala pitanja ---
  ['Koliko kostiju ima odrastao čovek?', 206],
  ['Koliko država ima Evropska unija?', 27],
  ['Koliko kilometara je obim Zemlje oko ekvatora?', 40075],
  ['Koliko metara je visok Mont Everest?', 8849],
  ['Koliko polja ima šahovska tabla?', 64],
  ['Koliko kilometara je u proseku Mesec udaljen od Zemlje?', 384400],
  ['Koliko metara je visok Burdž Kalifa?', 828],
  ['Koliko država ima Afrika?', 54],
  ['Koliko godina je imao Nikola Tesla kad je umro?', 86],
  ['Koliko metara je dug maraton?', 42195],
  ['Koliko godina je trajao Stogodišnji rat?', 116],
  ['Koliko stanovnika ima Srbija po popisu iz 2022?', 6647003],
  ['Koliko zuba ima odrastao čovek (sa umnjacima)?', 32],
  ['Koliko metara u sekundi prelazi zvuk u vazduhu na 20 °C?', 343],
  ['Koliko zvezdica ima na zastavi SAD?', 50],
  ['Koliko metara je visok Ajfelov toranj?', 330],
  ['Koliko stepenika vodi do vrha Ajfelovog tornja?', 1665],
  ['Koliko metara je visok Rtanj?', 1565],
  ['Koliko metara je visok Pančićev vrh na Kopaoniku?', 2017],
  ['Koliko metara je visok Midžor na Staroj planini?', 2169],
  ['Koliko kilometara je duga Drina?', 346],
  ['Koliko kilometara Dunava teče kroz Srbiju?', 588],
  ['Koliko kilometara je duga Velika Morava?', 185],
  ['Koliko metara je visoka Beograđanka?', 101],
  ['Koliko metara je visok Avala toranj?', 205],
  ['Koliko stanovnika ima grad Beograd po popisu iz 2022?', 1681405],
  ['Koliko grend slem titula je Novak Đoković osvojio zaključno sa 2024?', 24],
  ['Koliko je minuta trajao najduži teniski meč u istoriji (Isner – Mahut)?', 665],
  ['Koliko metara je visok Kilimandžaro?', 5895],
  ['Koliko metara je visok vodopad Anđeo, najviši na svetu?', 979],
  ['Koliko metara je bila visoka Keopsova piramida kad je izgrađena?', 147],
  ['Koliko metara je visoka Statua slobode zajedno sa postoljem?', 93],
  ['Koliko metara je visoka statua Hrista u Riju (bez postolja)?', 30],
  ['Koliko metara je visok Big Ben (Elizabetina kula)?', 96],
  ['Koliko kilometara je dug Panamski kanal?', 82],
  ['Koliko kilometara je dug tunel ispod Lamanša?', 50],
  ['Koliko kilometara je dug Nil?', 6650],
  ['Koliko kilometara u sekundi prelazi svetlost?', 299792],
  ['Koliko miliona kilometara je Zemlja u proseku udaljena od Sunca?', 150],
  ['Koliko ljudi je hodalo po Mesecu?', 12],
  ['Koliko država su članice Ujedinjenih nacija?', 193],
  ['Koliko kostiju ima u ljudskoj šaci (sa ručnim zglobom)?', 27],
  // --- vreme i kalendar ---
  ['Koliko je sati vremenska razlika između Beograda i Njujorka?', 6],
  // --- ljudsko telo ---
  ['Koliko hromozoma ima čovek?', 46],
  ['Koliko mlečnih zuba ima dete?', 20],
  ['Koliko centimetara je bio visok najviši čovek ikad (Robert Vadlou)?', 272],
  ['Koliko procenata Zemljine površine pokriva voda?', 71],
  // --- svemir ---
  ['Koliko planeta ima Sunčev sistem?', 8],
  ['Koliko dana traje jedna godina na Marsu (obilazak oko Sunca)?', 687],
  ['Koliko kilometara je prečnik Zemlje na ekvatoru?', 12756],
  ['Na kojoj visini (u km), otprilike, leti Međunarodna svemirska stanica?', 400],
  ['Koliko dana je trajao let Apola 11 (prvo sletanje na Mesec)?', 8],
  ['Koliko milijardi ljudi živi na Zemlji (2024)?', 8],
  // --- nauka i mere ---
  ['Koliko elemenata ima periodni sistem?', 118],
  ['Koji je atomski broj zlata?', 79],
  ['Na koliko stepeni Farenhajta ključa voda?', 212],
  ['Koliko metara ima jedna milja?', 1609],
  ['Koliko grama ima jedna funta?', 454],
  ['Koliko mililitara ima jedan američki galon?', 3785],
  // --- istorija ---
  ['Koliko godina je vladala kraljica Elizabeta II?', 70],
  ['Koliko godina je imala kraljica Elizabeta II kad je umrla?', 96],
  // --- tehnologija ---
  // --- sport ---
  ['Koliko puta je Brazil bio svetski prvak u fudbalu?', 5],
  ['Koliko puta je Jugoslavija/Srbija bila svetski prvak u košarci (muški)?', 5],
  ['Koliko centimetara je visok košarkaški koš?', 305],
  ['Koliko stotinki traje svetski rekord na 100 m (Jusein Bolt, 9,…)?', 958],
  ['Koliko nedelja je Novak Đoković ukupno bio prvi na ATP listi (zaključno sa 2024)?', 428],
  ['Koliko olimpijskih medalja ima Majkl Felps?', 28],
  ['Koliko timova igra u NBA ligi?', 30],
  ['Koliko reprezentacija igra na Svetskom prvenstvu u fudbalu 2026?', 48],
  ['Koliko kuglica ima na stolu na početku partije snukera (sa belom)?', 22],
  // --- igre ---
  ['Koliko karata ima standardni špil (bez džokera)?', 52],
  ['Koliko polja ima tabla za Monopol?', 40],
  ['Koliko malih kockica se vidi spolja na Rubikovoj kocki 3×3?', 26],
  // --- građevine i mesta ---
  ['Koliko metara je visok Empajer Stejt Bilding (do krova)?', 381],
  ['Koliko metara je visok Krivi toranj u Pizi?', 56],
  ['Koliko metara je dug most Golden Gejt?', 2737],
  ['Koliko spratova ima Burdž Kalifa?', 163],
  ['Koliko metara je visok hotel Burdž al Arab?', 321],
  ['Koliko kilometara je dug Suecki kanal?', 193],
  ['Koliko kilometara je dug Kineski zid sa svim ograncima (merenje iz 2012)?', 21196],
  ['Koliko metara je dubok Marijanski rov, najdublje mesto u okeanu (otprilike)?', 10935],
  ['Koliko metara je visok Hram Svetog Save zajedno sa krstom?', 82],
  ['Koliko kantona ima Švajcarska?', 26],
  ['Koliko država ima Južna Amerika?', 12],
  ['Koliko zemalja je u NATO savezu (2024)?', 32],
  ['Koliko kvadratnih kilometara ima Srbija (sa Kosovom i Metohijom)?', 88499],
  ['Koliko stanovnika ima grad Novi Sad po popisu iz 2022?', 368967],
  ['Koliko stanovnika ima grad Niš po popisu iz 2022?', 249501],
  ['Koliko metara je visok Triglav?', 2864],
  ['Koliko metara je visok Olimp?', 2918],
  ['Koliko metara je visok Vezuv?', 1281],
  ['Koliko metara je visok Mon Blan (otprilike)?', 4806],
  // --- kultura ---
  ['Koliko simfonija je napisao Betoven?', 9],
  ['Koliko epizoda ima serija Prijatelji?', 236],
  ['Koliko minuta traje film Titanik (1997)?', 194],
  ['Koliko Oskara je osvojio film Titanik?', 11],
  ['Koliko slova ima srpska azbuka?', 30],
  // --- životinje ---
  ['Koliko meseci traje trudnoća slonice, otprilike?', 22],
  ['Kolika je najveća brzina geparda u km/h, otprilike?', 110],
  // --- još geografije ---
  ['Sa koliko država se graniči Srbija?', 8],
  ['Koliko vremenskih zona ima Rusija?', 11],
  ['Koliko metara je duboko Bajkalsko jezero, najdublje na svetu?', 1642],
  ['Koliko kilometara je duga Tisa?', 966],
  ['Koliko metara je visok Fudži?', 3776],
  ['Koliko metara je visok Elbrus, najviši vrh Evrope?', 5642],
  ['Koliko metara je visok Akonkagva, najviši vrh Južne Amerike?', 6961],
  ['Koliko metara je visok Bobotov kuk na Durmitoru?', 2523],
  ['Koliko metara je visoka Đeravica?', 2656],
  ['Koliko metara je dubok kanjon Tare na najdubljem mestu (otprilike)?', 1300],
  ['Koliko metara je visok Nijagarin vodopad Potkovica (otprilike)?', 51],
  // --- telo i životinje ---
  ['Koliko kostiju ima ljudska lobanja?', 22],
  ['Koliko pari rebara ima čovek?', 12],
  ['Koliko procenata ljudskog tela čini voda, otprilike?', 60],
  ['Koliko puta dnevno otkuca srce, otprilike?', 100000],
  ['Koliko sati dnevno spava koala, otprilike?', 20],
  ['Koliko km/h postiže sivi soko u obrušavanju, otprilike?', 320],
  // --- svemir ---
  ['Na koliko stepeni Celzijusa ključa voda na vrhu Everesta, otprilike?', 70],
  ['Koliko sati traje jedan dan na Jupiteru, otprilike?', 10],
  ['Koliko hiljada Zemalja bi stalo u Sunce, otprilike?', 1300],
  ['Koliko stepeni Celzijusa je na površini Venere, otprilike?', 465],
  // --- istorija i kultura ---
  ['Koliko godina je imao Mocart kad je umro?', 35],
  ['Koliko knjiga ima serijal o Hariju Poteru?', 7],
  ['Koliko sezona ima serija Igra prestola?', 8],
  ['Koliko žica ima koncertna harfa?', 47],
  ['Koliko slova ima grčki alfabet?', 24],
  // --- sport ---
  ['Koliko igrača ima ragbi tim na terenu?', 15],
  ['Koliko rupa ima standardni golf teren?', 18],
  ['Koliko je najviše poena moguće jednom serijom od 3 strelice u pikadu?', 180],
  ['Koliki je najveći mogući brejk u snukeru?', 147],
  ['Koliki je savršen rezultat u kuglanju (bouling)?', 300],
  ['Koliko centimetara je visoka odbojkaška mreža za muškarce?', 243],
  ['Koji redni broj su imale Olimpijske igre u Parizu 2024?', 33],
  ['Koliko puta je Rafael Nadal osvojio Rolan Garos?', 14],
  ['Koliko grend slem titula je osvojio Rodžer Federer?', 20],
  ['Koliko minuta traje NBA utakmica (bez produžetaka)?', 48],
  ['Koliko olimpijskih zlata u vaterpolu je osvojila Srbija (od 2006)?', 3],
  // --- svakodnevica ---
  ['Koliko kalorija ima jedan gram masti?', 9],
  ['Koliko piksela u širinu ima Full HD ekran?', 1920],
  ['Koliko znakova je bilo dozvoljeno u tvitu na početku Tvitera?', 140],
  ['Koliko cifara ima JMBG?', 13],
  ['Koji je međunarodni pozivni broj Srbije?', 381],
  ['Koji je broj hitne pomoći u Srbiji?', 194],
];

// English: universal facts translated, Serbia-specific ones swapped for international/UK/US ones.
const QUESTIONS_EN = [
  // --- MADHOUSE: numbers nobody knows by heart ---
  // Food and drink
  ["Roughly how many grams of sugar are in a 330 ml can of Coca-Cola?", 35],
  ["Roughly how many litres of milk does it take to make 1 kg of hard cheese?", 10],
  ["Roughly how many litres of maple sap does it take to make 1 litre of maple syrup?", 40],
  ["How many hot dogs did Joey Chestnut eat in 10 minutes to set the 2021 record?", 76],
  ["Roughly how many seeds are on the outside of one strawberry?", 200],
  ["Roughly how many kernels are on an average ear of corn?", 800],
  ["Roughly how many eggs does a modern laying hen lay in a year?", 300],
  ["Roughly how many litres of water does it take to grow the cotton for one T-shirt?", 2700],
  ["Roughly how many litres of water does it take to produce 1 kg of beef?", 15000],
  ["How many Big Macs had Don Gorske eaten by May 2018?", 30000],
  ["Roughly how many calories are in a kilogram of body fat?", 7700],
  // Animals, but the weird stuff
  ["How many teeth does an adult dog have?", 42],
  ["How many teeth does an adult cat have?", 30],
  ["How many toes does a cat have in total, on all four paws?", 18],
  ["Roughly how many hours a day does a cat sleep?", 15],
  ["How many eyelids does a camel have on each eye?", 3],
  ["Roughly how fast can an ostrich run, in km/h?", 70],
  ["Roughly how many kilograms does an adult male African elephant weigh?", 6000],
  ["Roughly how many days does a housefly live?", 28],
  ["Roughly how many times per second does a hummingbird beat its wings?", 50],
  ["How many eyes do most spiders have?", 8],
  ["How many compartments does a cow's stomach have?", 4],
  ["How many arms does a squid have, counting its two long tentacles?", 10],
  ["How many legs does a lobster have, counting its claws?", 10],
  ["Roughly how many kilograms does a blue whale's heart weigh?", 180],
  ["Roughly how many metres long can a blue whale grow?", 30],
  ["Roughly how many teeth does a great white shark have at any one time?", 300],
  ["The leggiest animal ever found (a millipede, 2021) has how many legs?", 1306],
  ["Scientists estimate the oldest known Greenland shark was at least how many years old?", 272],
  ["Roughly how many million eggs can an ocean sunfish carry at once?", 300],
  ["Roughly how many centimetres long is a giraffe's tongue?", 50],
  ["Roughly how many days can a cockroach live without its head?", 7],
  ["Roughly how many kilometres does an Arctic tern fly on its yearly migration?", 70000],
  ["At what altitude, in metres, did a Rüppell's vulture collide with a plane in 1973?", 11300],
  ["How many metres deep is the record dive of a Cuvier's beaked whale?", 2992],
  ["How many seconds is the record for the longest flight by a chicken?", 13],
  ["Roughly how fast can a greyhound run, in km/h?", 72],
  ["Up to roughly how many eggs can a queen bee lay in a single day?", 2000],
  ["How many stomachs does a starfish have?", 2],
  // The human body
  ["Roughly how many bones does a newborn baby have?", 300],
  ["Roughly how many metres long is the adult small intestine?", 6],
  ["Roughly how many hairs are on the average human head?", 100000],
  ["Roughly how many times a minute does a person blink?", 15],
  ["Roughly how many words does the average person speak per day?", 16000],
  ["Roughly how many breaths does an adult take per day?", 20000],
  ["Roughly how many hours a day does a newborn baby sleep?", 16],
  // Records and maniacs
  ["How old was Jeanne Calment, the oldest person who ever lived?", 122],
  ["How many children did the woman with the most children ever have (per Guinness)?", 69],
  ["How many kilograms did the heaviest man ever weigh, at his peak?", 635],
  ["Roughly how many centimetres tall was the shortest adult man ever?", 55],
  ["For how many minutes did Budimir Šobat hold his breath in his 2021 world record (rounded down)?", 24],
  ["How many hours did the longest kiss on record (Thailand, 2013) last, rounded down?", 58],
  ["How many digits of pi did Rajveer Meena recite from memory in 2015?", 70000],
  ["How many centimetres is the men's high jump world record (Sotomayor)?", 245],
  ["How many centimetres is the men's long jump world record (Powell)?", 895],
  ["How fast, in km/h, was John Isner's record serve (the fastest one the ATP recognises)?", 253],
  ["How many steps do runners climb in the Empire State Building Run-Up?", 1576],
  ["Britney Gallivan set a record by folding a single sheet of paper in half how many times?", 12],
  ["How many times was park ranger Roy Sullivan struck by lightning (and survived)?", 7],
  ["How many own goals did a Madagascan team score in protest in a single 2002 league match?", 149],
  ["Roughly how many minutes did Armstrong and Aldrin spend walking on the Moon?", 151],
  // Space, the silly side
  ["How many sunrises do astronauts on the ISS see every 24 hours?", 16],
  ["Roughly how fast does the International Space Station travel, in km/h?", 28000],
  ["Roughly how hot is a bolt of lightning, in °C?", 30000],
  ["How many Earth days does one day (one spin) on Venus last?", 243],
  // Buildings and landmarks, the odd numbers
  ["How many tonnes of paint are used each time the Eiffel Tower is repainted?", 60],
  ["By roughly how many centimetres can the Eiffel Tower grow on a hot summer day?", 15],
  ["Roughly how many rivets hold the Eiffel Tower together?", 2500000],
  ["How many centimetres long is the Statue of Liberty's index finger?", 244],
  ["How many rooms does Buckingham Palace have?", 775],
  ["How many rooms does the White House have?", 132],
  ["How many windows does the Empire State Building have?", 6514],
  ["Roughly how many days did it take to build the Empire State Building?", 410],
  ["Roughly how many million bricks were used to build the Empire State Building?", 10],
  ["How many years did it take to carve Mount Rushmore?", 14],
  ["How many metres tall is each face on Mount Rushmore?", 18],
  ["How many steps lead up to the top of Big Ben's tower?", 334],
  ["Roughly how many tonnes does the Big Ben bell weigh?", 14],
  ["Roughly how many stone statues (moai) are there on Easter Island?", 900],
  ["Roughly how many terracotta warriors have been found in China?", 8000],
  ["How many steps make up the Spanish Steps in Rome?", 135],
  ["Roughly how many litres of water are in an Olympic swimming pool?", 2500000],
  // Games, toys and sport trivia nobody knows
  ["What do all the numbers on a roulette wheel add up to?", 666],
  ["How many pockets are on a European roulette wheel, including the zero?", 37],
  ["How many dots are there in total in a double-six set of dominoes?", 168],
  ["How many squares of all sizes are there on a chessboard?", 204],
  ["How many dimples does a golf ball most commonly have?", 336],
  ["How many ways can six standard 2×4 LEGO bricks be combined?", 915103765],
  ["How many possible number combinations are there in EuroMillions?", 139838160],
  ["How many blocks come in a standard game of Jenga?", 54],
  ["How many little houses come in a standard Monopoly set?", 32],
  ["How many cards are in a tarot deck?", 78],
  ["How many points is the letter Q worth in English Scrabble?", 10],
  ["How many stitches are on an official Major League baseball?", 108],
  ["How many feathers are on a badminton shuttlecock?", 16],
  ["How many seconds is the NBA shot clock?", 24],
  ["How many laps is the Monaco Grand Prix?", 78],
  ["How many hurdles are in a 110 m hurdles race?", 10],
  ["How many grams must an Olympic gold medal contain in actual gold (at least)?", 6],
  ["Roughly how many tennis balls are used at Wimbledon each year?", 55000],
  ["Roughly how many kilometres long is the Tour de France?", 3500],
  ["Roughly how many grams does a tennis ball weigh?", 58],
  ["How many centimetres wide is a football goal?", 732],
  ["How many centimetres high is a tennis net in the middle, roughly?", 91],
  // Tech and everyday absurd numbers
  ["How many seconds long is the first video ever uploaded to YouTube?", 19],
  ["How many characters fit in one SMS text message?", 160],
  ["How many kilobytes fit on a 3.5-inch floppy disk?", 1440],
  ["How many songs did the first iPod promise to put in your pocket?", 1000],
  ["How many keys does a standard full-size US keyboard have?", 104],
  // Films, fairy tales and history oddities
  ["How many official James Bond films had been made by 2021?", 25],
  ["How many films are in the main Fast & Furious series (up to 2023)?", 10],
  ["How many films are in the main Star Wars saga (the Skywalker episodes)?", 9],
  ["How many Rocky films are there (not counting Creed)?", 6],
  ["How many years did Sleeping Beauty sleep?", 100],
  ["How many lifeboats did the Titanic carry?", 20],
  ["Roughly how many minutes did the Titanic take to sink after hitting the iceberg?", 160],
  ["How many seconds did the Wright brothers' first powered flight last?", 12],
  ["Roughly how many lakes does Finland have?", 188000],
  ["Roughly how many islands make up the Maldives?", 1190],
  ["How many countries share a land border with China?", 14],
  // --- other questions ---
  ["How many bones does an adult human have?", 206],
  ["How many countries are in the European Union?", 27],
  ["About how many kilometres is the Earth's circumference at the equator?", 40075],
  ["How many metres tall is Mount Everest?", 8849],
  ["How many squares are on a chessboard?", 64],
  ["On average, about how many kilometres away is the Moon?", 384400],
  ["How many metres tall is the Burj Khalifa?", 828],
  ["How many countries are there in Africa?", 54],
  ["How old was Nikola Tesla when he died?", 86],
  ["How many metres long is a marathon?", 42195],
  ["How many years did the Hundred Years' War actually last?", 116],
  ["How many teeth does an adult have (including wisdom teeth)?", 32],
  ["How many metres per second does sound travel in air at 20 °C, roughly?", 343],
  ["How many stars are on the US flag?", 50],
  ["About how many metres tall is the Eiffel Tower today?", 330],
  ["How many steps lead to the top of the Eiffel Tower?", 1665],
  ["How many Grand Slam singles titles had Novak Djokovic won by the end of 2024?", 24],
  ["How many minutes did the longest tennis match in history last (Isner vs Mahut)?", 665],
  ["How many metres tall is Kilimanjaro?", 5895],
  ["How many metres tall is Angel Falls, the world's highest waterfall?", 979],
  ["About how many metres tall was the Great Pyramid of Giza when it was built?", 147],
  ["How many metres tall is the Statue of Liberty, including its pedestal?", 93],
  ["How many metres tall is Christ the Redeemer in Rio (without the pedestal)?", 30],
  ["How many metres tall is Big Ben's tower (the Elizabeth Tower)?", 96],
  ["About how many kilometres long is the Panama Canal?", 82],
  ["About how many kilometres long is the Channel Tunnel?", 50],
  ["About how many kilometres long is the Nile?", 6650],
  ["How many kilometres per second does light travel (rounded down)?", 299792],
  ["On average, about how many million kilometres is the Earth from the Sun?", 150],
  ["How many people have walked on the Moon?", 12],
  ["How many countries are members of the United Nations?", 193],
  ["How many bones are in the human hand (including the wrist)?", 27],
  ["How many hours ahead of New York is London (most of the year)?", 5],
  ["How many chromosomes does a human have?", 46],
  ["How many baby teeth does a child have?", 20],
  ["How many centimetres tall was the tallest man ever (Robert Wadlow)?", 272],
  ["About what percentage of the Earth's surface is covered by water?", 71],
  ["How many Earth days does it take Mars to orbit the Sun?", 687],
  ["About how many kilometres is the Earth's diameter at the equator?", 12756],
  ["Roughly how many kilometres up does the International Space Station orbit?", 400],
  ["About how many days did the Apollo 11 mission last?", 8],
  ["Roughly how many billion people lived on Earth in 2024?", 8],
  ["How many elements are in the periodic table?", 118],
  ["What is the atomic number of gold?", 79],
  ["At how many degrees Fahrenheit does water boil (at sea level)?", 212],
  ["How many metres are in a mile (rounded)?", 1609],
  ["How many grams are in a pound (rounded)?", 454],
  ["How many millilitres are in a US gallon (rounded)?", 3785],
  ["How many years did Queen Elizabeth II reign?", 70],
  ["How old was Queen Elizabeth II when she died?", 96],
  ["In what year was Google founded?", 1998],
  ["In what year was the first iPhone released?", 2007],
  ["How many times have Brazil won the men's football World Cup?", 5],
  ["How many centimetres high is a basketball hoop?", 305],
  ["Usain Bolt's 100 m world record is 9.xx seconds. What is it in hundredths of a second?", 958],
  ["How many Olympic medals did Michael Phelps win in total?", 28],
  ["How many teams play in the NBA?", 30],
  ["How many teams play at the 2026 FIFA World Cup?", 48],
  ["How many balls are on a snooker table at the start of a frame (including the cue ball)?", 22],
  ["How many spaces are there around a Monopoly board?", 40],
  ["How many tiles are in a standard double-six set of dominoes?", 28],
  ["How many small cubes are visible from the outside of a 3×3 Rubik's Cube?", 26],
  ["How many metres tall is the Empire State Building (to the roof)?", 381],
  ["About how many metres tall is the Leaning Tower of Pisa?", 56],
  ["How many metres long is the Golden Gate Bridge in total?", 2737],
  ["How many floors does the Burj Khalifa have?", 163],
  ["How many metres tall is the Burj Al Arab hotel?", 321],
  ["About how many kilometres long is the Suez Canal?", 193],
  ["How many kilometres long is the Great Wall of China with all its branches (2012 survey)?", 21196],
  ["About how many metres deep is the Mariana Trench, the deepest point in the ocean?", 10935],
  ["How many cantons does Switzerland have?", 26],
  ["How many countries are there in South America?", 12],
  ["How many countries were in NATO in 2024?", 32],
  ["About how many metres tall is Mount Olympus?", 2918],
  ["About how many metres tall is Mount Vesuvius?", 1281],
  ["About how many metres tall is Mont Blanc?", 4806],
  ["How many symphonies did Beethoven write?", 9],
  ["How many episodes of Friends are there?", 236],
  ["How many minutes long is the film Titanic (1997)?", 194],
  ["How many Oscars did the film Titanic win?", 11],
  ["Roughly how many months does an elephant pregnancy last?", 22],
  ["Roughly what top speed can a cheetah reach, in km/h?", 110],
  ["How many time zones does Russia have?", 11],
  ["How many metres deep is Lake Baikal, the deepest lake in the world?", 1642],
  ["How many metres tall is Mount Fuji?", 3776],
  ["How many metres tall is Mount Elbrus, the highest peak in Europe?", 5642],
  ["How many metres tall is Aconcagua, the highest peak in South America?", 6961],
  ["About how many metres high is Niagara's Horseshoe Falls?", 51],
  ["How many bones are in the human skull?", 22],
  ["How many pairs of ribs does a human have?", 12],
  ["Roughly what percentage of the human body is water?", 60],
  ["Roughly how many times does a human heart beat in a day?", 100000],
  ["Roughly how many hours a day does a koala sleep?", 20],
  ["Roughly how fast can a peregrine falcon dive, in km/h?", 320],
  ["Roughly at what temperature in °C does water boil on the summit of Everest?", 70],
  ["Roughly how many hours long is a day on Jupiter?", 10],
  ["Roughly how many thousand Earths could fit inside the Sun?", 1300],
  ["Roughly how hot is the surface of Venus, in °C?", 465],
  ["In what year was Pluto demoted from being a planet?", 2006],
  ["How old was Mozart when he died?", 35],
  ["How many books are in the main Harry Potter series?", 7],
  ["How many seasons does Game of Thrones have?", 8],
  ["How many strings does a concert harp have?", 47],
  ["How many letters are in the Greek alphabet?", 24],
  ["How many players does a rugby union team have on the pitch?", 15],
  ["How many holes are on a standard golf course?", 18],
  ["What is the highest score possible with three darts?", 180],
  ["What is the maximum break in snooker (without a free ball)?", 147],
  ["What is a perfect score in ten-pin bowling?", 300],
  ["How many centimetres high is a men's volleyball net?", 243],
  ["Paris 2024 was the Games of which Olympiad (what number)?", 33],
  ["How many times did Rafael Nadal win the French Open?", 14],
  ["How many Grand Slam singles titles did Roger Federer win?", 20],
  ["How many minutes long is an NBA game (without overtime)?", 48],
  ["How many calories are in one gram of fat?", 9],
  ["How many pixels wide is a Full HD screen?", 1920],
  ["How many characters were allowed in a tweet when Twitter started?", 140],
  ["How many senators sit in the US Senate?", 100],
  ["How many members sit in the US House of Representatives?", 435],
  ["How many metres tall is Ben Nevis, the UK's highest mountain?", 1345],
  ["About how many metres tall is the Shard in London?", 310],
  ["How many metres tall is the London Eye?", 135],
  ["How many years did Queen Victoria reign?", 63],
  ["Abraham Lincoln was which number US president?", 16],
  ["How many players does a baseball team have on the field?", 9],
  ["How many points is a touchdown worth in American football (before the extra point)?", 6],
  ["How many yards are there between the goal lines of an American football field?", 100],
  ["How many feet are in a mile?", 5280],
  ["How many ounces are in a pound?", 16],
  ["How many millilitres are in a British pint (rounded)?", 568],
  ["In what year was the first Star Wars film released?", 1977],
  ["How many players per team are on the ice in ice hockey (including the goalie)?", 6],
  ["In what year did the Wright brothers make their first powered flight?", 1903],
  ["How many sides does a British 50p coin have?", 7],
  ["How many squares are on a Scrabble board?", 225],
  ["How many tiles are in a standard English Scrabble set?", 100],
  ["How many pieces are on the board at the start of a chess game?", 32],
  ["How many black keys does a standard piano have?", 36],
  ["How many countries share a land border with Germany?", 9],
  ["How many US states border Canada?", 13],
  ["In what year was the Eiffel Tower completed?", 1889],
  ["How many times have Germany (including West Germany) won the men's football World Cup?", 4],
  ["How many World Cups did Pelé win?", 3],
  ["Absolute zero is minus how many degrees Celsius (rounded)?", 273],
  ["Roughly how many litres of blood does an adult have?", 5],
  ["How many Oscars did The Lord of the Rings: The Return of the King win?", 11],
  ["How old was Elvis Presley when he died?", 42],
  ["How many sonnets did Shakespeare write?", 154],
  ["How many metres tall is Denali, the highest peak in North America?", 6190],
  ["How many metres tall is Mount Kosciuszko, Australia's highest peak?", 2228],
  ["How many provinces does Canada have?", 10],
  ["How many years did Nelson Mandela spend in prison?", 27],
  ["How many Apollo missions landed people on the Moon?", 6],
  ["How many moons does Mars have?", 2],
  ["How many neck vertebrae does a giraffe have?", 7],
  ["How many minutes does a rugby union match last (without stoppages)?", 80],
  ["How many balls are bowled in an over in cricket?", 6],
  ["How many Pokémon were in the original Pokémon Red and Blue?", 151],
  ["What is the international dialling code for the UK?", 44],
  ["How many digits are in a standard Visa or Mastercard card number?", 16],
];

const fmtAll = (n) => fmtNum(n);
// Godine se pišu bez razdvajanja hiljada („1998“, a ne „1.998“).
const isYear = (q = '') => /^In what year|^Koje godine|^U kojoj godini/i.test(q);
const fmtIn = (g) => (isYear(g?.question) ? (n) => String(n) : fmtAll);

// Broj iz onoga što je neko otkucao. Srpski: „1.500“ = 1500, „1.5“ i „1,5“ = 1,5.
// Engleski: „1,500“ = 1500, „1.5“ i „1,5“ = 1,5. Tačka/zarez pa tačno 3 cifre = hiljade (u jeziku gde je to običaj).
// Može i „2 miliona“, „1,5 mlrd“, „3k“; jedinice iza broja („8849 m“, „20 min“) se zanemaruju.
export function parseNum(raw) {
  const s = String(raw ?? '').trim().toLowerCase().replace(/[\s'’_]/g, '');
  const m = s.match(/-?\d[\d.,]*/);
  if (!m) return NaN;
  let num = m[0].replace(/[.,]+$/, '');
  const rest = s.slice(m.index + m[0].length);
  const thousandsSep = getLang() === 'en' ? ',' : '.';
  const dots = (num.match(/\./g) ?? []).length;
  const commas = (num.match(/,/g) ?? []).length;
  if (dots && commas) {
    const dec = num.lastIndexOf('.') > num.lastIndexOf(',') ? '.' : ',';
    num = num.split(dec === '.' ? ',' : '.').join('').replace(dec, '.');
  } else if (dots || commas) {
    const sep = dots ? '.' : ',';
    const count = dots || commas;
    const grouped = new RegExp(`^-?\\d{1,3}(\\${sep}\\d{3})+$`).test(num);
    if (grouped && (sep === thousandsSep || count > 1)) num = num.split(sep).join('');
    else if (count === 1) num = num.replace(sep, '.');
    else return NaN;
  }
  const mul = /^(mlrd|milijard|billion|bn(?![a-z]))/.test(rest) ? 1e9
    : /^(mil|mln)/.test(rest) ? 1e6
      : /^(k(?![a-z])|hilj|thousand)/.test(rest) ? 1e3 : 1;
  const n = Number(num) * mul;
  return Number.isFinite(n) ? n : NaN;
}


export function start(ctx) {
  const QUESTIONS = byLang({ sr: QUESTIONS_SR, en: QUESTIONS_EN });
  const rounds = randPick([4, 5, 5, 6]);
  ctx.state.game = {
    id: 'closest', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds, step: 'intro',
    // Pitanja (sa odgovorima) su tajna: na telefone ide samo tekst trenutnog pitanja.
    // Ista se ne ponavljaju dok ne prođu sva (pamti uređaj koji vodi igru).
    _qs: pickFresh(`closest:${getLang()}`, QUESTIONS, rounds, (q) => q[0]),
    _twists: pickTwists('closest', TWISTS, rounds).map((t) => t.id),
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  const [question, value] = g._qs[(g.round - 1) % g._qs.length];
  const tw = g._twists[g.round - 1] ?? 'classic';
  Object.assign(g, {
    question, tw, answer: null, guessed: [], _answer: value, _guesses: {}, result: null, step: 'guess',
    // 🔍 Trag: broj cifara (godine i tako su 4 cifre — i to je trag)
    digits: tw === 'hint' ? String(Math.floor(Math.abs(value))).length : null,
  });
  g.ids = ctx.activePlayers().map((p) => p.id);
  const ms = guessMs(tw);
  startTimer(ctx, g, ms);
  ctx.sound('go');
  ctx.broadcast();
  ctx.after(ms, () => reveal(ctx, g.round));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type !== 'guess' || g.step !== 'guess' || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from)) return;
  if (g.tw === 'range') {
    const lo = parseNum(payload.lo);
    const hi = parseNum(payload.hi);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
    g._guesses[from] = { lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
  } else {
    const n = parseNum(payload.value);
    if (!Number.isFinite(n)) return;
    g._guesses[from] = n;
  }
  if (!g.guessed.includes(from)) g.guessed.push(from);
  ctx.sound('pass');
  if (g.ids.every((id) => g.guessed.includes(id) || !ctx.player(id)?.connected)) reveal(ctx, g.round);
  else ctx.broadcast();
}

const revealMs = (n) => 250 + n * REVEAL_STEP + 300;

// Mesta po `diff` (manje = bolje); isti razmak = isto mesto. Redovi sa `out` idu na kraj, bez mesta.
function rank(rows) {
  rows.sort((a, b) => (a.out - b.out) || (a.diff - b.diff));
  let place = 0;
  rows.forEach((r, i) => {
    if (i > 0 && (r.diff !== rows[i - 1].diff || r.out !== rows[i - 1].out)) place = i;
    r.place = r.out ? null : place + 1;
  });
  return rows;
}

// Bodovanje runde po preokretu. guesses: { id: broj } ili (Opseg) { id: {lo, hi} }.
export function score(tw, answer, guesses) {
  const entries = Object.entries(guesses);
  if (tw === 'range') {
    // Opseg širi od samog tačnog broja (npr. 0–999999999) ne boduje se — inače „sve“ uvek pobeđuje.
    const maxWidth = Math.max(1, Math.abs(answer));
    const rows = rank(entries.map(([id, x]) => {
      const inside = x.lo <= answer && answer <= x.hi;
      const wide = inside && x.hi - x.lo > maxWidth;
      // širina opsega; promašaji (i preširoki) idu na kraj (po tome koliko su promašili)
      return { id, lo: x.lo, hi: x.hi, v: (x.lo + x.hi) / 2, out: inside && !wide ? 0 : 1, wide: wide || undefined, diff: inside ? x.hi - x.lo : Math.min(Math.abs(x.lo - answer), Math.abs(x.hi - answer)) };
    }));
    rows.forEach((r) => { r.pts = r.out ? 0 : POINTS[r.place - 1] ?? 0; });
    return { rows };
  }
  const base = entries.map(([id, v]) => ({ id, v, diff: Math.abs(v - answer), out: tw === 'under' && v > answer ? 1 : 0 }));
  const rows = rank(base);
  if (tw === 'zone') {
    rows.forEach((r) => { r.pts = r.diff <= Math.abs(answer) * 0.1 ? 3 : r.diff <= Math.abs(answer) * 0.25 ? 1 : 0; });
    return { rows };
  }
  if (tw === 'crowd') {
    const avg = rows.length ? rows.reduce((t, r) => t + r.v, 0) / rows.length : answer;
    const avgDiff = Math.abs(avg - answer);
    rows.forEach((r) => { r.pts = (r.diff < avgDiff ? 2 : 0) + (r.place === 1 && rows.length > 1 ? 1 : 0); });
    return { rows, avg };
  }
  const mul = tw === 'double' ? 2 : 1;
  rows.forEach((r) => { r.pts = r.out ? 0 : (POINTS[r.place - 1] ?? 0) * mul; });
  return { rows };
}

function reveal(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'guess') return;
  ctx.clearTimers();
  stopTimer(g);
  const answer = g._answer;
  const { rows, avg } = score(g.tw, answer, g._guesses);
  for (const r of rows) {
    const p = ctx.player(r.id);
    if (p) p.score += r.pts;
  }
  g.answer = answer;
  g.avg = avg ?? null;
  g.result = rows;
  g.ms = revealMs(rows.length);
  g.step = 'reveal';
  ctx.sound('end');
  ctx.broadcast();
  revealSound(ctx, rows.length);
  ctx.after(7000 + rows.length * REVEAL_STEP, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Brojevna linija od najmanje do najveće vrednosti (procene + tačan odgovor).
// Kad se vrednosti razlikuju i po 30 puta i više, skala je logaritamska — da se bliske procene ne slepe u jednu tačku.
function lineOf(values) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  if (hi === lo) return { pos: () => 50, lo, hi };
  if (lo > 0 && hi / lo > 30) {
    const a = Math.log10(lo);
    const b = Math.log10(hi);
    return { pos: (v) => 4 + ((Math.log10(v) - a) / (b - a)) * 92, lo, hi, log: true };
  }
  return { pos: (v) => 4 + ((v - lo) / (hi - lo)) * 92, lo, hi };
}

// Oznake koje su preblizu idu jedna iznad druge (kao stubić od avatara), da se ne preklope.
// Svaka oznaka zauzima avatar + broj pored njega (≈13% širine); blizu desne ivice broj ide levo.
const MARK_W = 13;
const flipped = (x) => x > 85;
function rowsFor(marks) {
  const right = [];
  return marks.map((m) => {
    const [a, b] = flipped(m.x) ? [m.x - MARK_W, m.x + 2] : [m.x - 2, m.x + MARK_W];
    let row = right.findIndex((r) => r <= a);
    if (row < 0) row = right.length < 6 ? right.length : right.indexOf(Math.min(...right));
    right[row] = b;
    return row;
  });
}

const hintTag = (g) => (g.digits ? `<div class="closest-hint">🔍 ${L('Tačan odgovor ima', 'The answer has')} <b>${g.digits}</b> ${g.digits === 1 ? L('cifru', 'digit') : g.digits < 5 ? L('cifre', 'digits') : L('cifara', 'digits')}</div>` : '');
// Kako se procena ispisuje (Opseg: „od–do“).
const valOf = (g, r, fmt) => (g.tw === 'range' ? `${fmt(r.lo)}–${fmt(r.hi)}` : fmt(r.v));
function noteOf(g, r, fmt) {
  if (g.tw === 'range') return r.wide ? L('preširok', 'too wide') : r.out ? L('promašen', 'missed') : `${L('širina', 'width')} ${fmt(r.diff)}`;
  if (g.tw === 'under' && r.out) return L('preko!', 'over!');
  return `±${fmt(r.diff)}`;
}

// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'guess' ? g.ids.filter((id) => !g.guessed.includes(id)) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  const r = g.result?.find?.((x) => x.id === p.id);
  if (!r) return g.ids?.includes(p.id) ? L('💤 bez procene', '💤 no guess') : '';
  const fmt = fmtIn(g);
  return `${valOf(g, r, fmt)} (${noteOf(g, r, fmt)})`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const fmt = fmtIn(g);
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(hero(), L(`${g.rounds} pitanja · samo brojevi · nema guglanja 😄 · pazi na preokrete 🌀`, `${g.rounds} questions · numbers only · no googling 😄 · watch out for twists 🌀`));
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>${twistBadge(twistOf(g), g.step === 'guess')}`;
  const q = `<h1 class="big-question">${esc(g.question)}</h1>`;
  if (g.step === 'guess') {
    return `
      <section data-twist="${g.tw ?? 'classic'}" class="talk-live">${label}${q}${hintTag(g)}
        <div class="dartboard">${targetArt()}<span class="darts">${g.guessed.map((_, i) => {
          // Svaka procena = strelica u meti (nikad u centar — ko je najbliži saznaje se tek na kraju). Nova strelica je nov element.
          const a = i * 2.4 + 0.6;
          const rad = 24 + ((i * 37) % 17);
          return `<i class="dart" style="--x:${(50 + Math.cos(a) * rad).toFixed(1)}%; --y:${(42 + Math.sin(a) * rad * 0.82).toFixed(1)}%; --r:${((i * 53) % 30) - 15}deg">${dartArt()}</i>`;
        }).join('')}</span></div>
        <p class="rules">${g.tw === 'range' ? L('Upiši opseg (od–do) na telefonu', 'Type a range (from–to) on your phone') : L('Upiši procenu na telefonu', 'Type your guess on your phone')} · ${g.guessed.length}/${g.ids.length}</p>
        ${timerHost(g)}
        <ul class="player-row">${g.ids.map((id) => `<li class="player-chip ${g.guessed.includes(id) ? 'cashed' : ''}"><span class="avatar">${P(players, id)?.avatar}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span><span>${g.guessed.includes(id) ? '✅' : '🤔'}</span></li>`).join('')}</ul>
      </section>`;
  }
  const n = g.result.length;
  const range = g.tw === 'range';
  const values = [g.answer, ...g.result.flatMap((r) => (range ? [r.lo, r.hi] : [r.v])), ...(g.avg != null ? [g.avg] : [])];
  const line = lineOf(values);
  let marks;
  let rows;
  if (range) {
    // Opseg: svaki igrač je svoja duž, jedna ispod druge.
    const list = [...g.result].sort((a, b) => a.lo - b.lo).slice(0, 8);
    rows = Math.max(1, list.length);
    marks = list.map((r, k) => {
      const x1 = line.pos(r.lo);
      const x2 = line.pos(r.hi);
      return `<div class="span ${r.place === 1 ? 'best' : ''} ${r.out ? 'out' : ''}" style="left:${x1}%; width:${Math.max(0.8, x2 - x1)}%; --row:${k}; --k:${k}"><span class="avatar">${P(players, r.id)?.avatar ?? ''}</span></div>`;
    }).join('');
  } else {
    const list = g.result.map((r) => ({ r, x: line.pos(r.v) })).sort((a, b) => a.x - b.x);
    const rowOf = rowsFor(list);
    rows = Math.max(1, ...rowOf.map((x) => x + 1));
    // Procene padaju kao čiode (sleva nadesno, --k); najbliža na kraju dobije zvezdu i varnice.
    marks = list.map((m, k) => `<div class="mark pin ${m.r.place === 1 ? 'best' : ''} ${m.r.out ? 'out' : ''} ${flipped(m.x) ? 'flip' : ''}" style="left:${m.x}%; --row:${rowOf[k]}; --k:${k}"><i class="pin-needle"></i><span class="pin-head">${m.r.place === 1 && m.r.pts ? `${burstBack()}${sparks(12)}` : ''}<span class="avatar">${P(players, m.r.id)?.avatar ?? ''}</span></span><span class="t">${fmt(m.r.v)}</span></div>`).join('');
  }
  return `
    <section data-twist="${g.tw ?? 'classic'}" class="talk-live closest-reveal" style="--late:${g.ms ?? 0}ms; --flag:${500 + Math.min(n, 8) * 110}ms">${label}${q}
      <div class="answer-big">${L('Tačno', 'Answer')}: <b>${fmt(g.answer)}</b>${g.avg != null ? ` <small class="closest-avg">👥 ${L('prosek', 'average')} ${fmt(Math.round(g.avg))}</small>` : ''}</div>
      <div class="timeline num-line ${range ? 'ranges' : ''}" style="--rows:${rows}">
        <div class="axis"></div>
        <div class="target-line flag ${line.pos(g.answer) > 80 ? 'left' : ''}" style="left:${line.pos(g.answer)}%">${flagArt(fmt(g.answer))}</div>
        ${g.avg != null ? `<div class="target-line avg-line" style="left:${line.pos(g.avg)}%"><span>👥</span></div>` : ''}
        ${marks}
      </div>
      ${n ? '' : `<p class="rules">${L('Niko nije poslao procenu 🦗', 'Nobody sent a guess 🦗')}</p>`}
      <ol ${resultsAttrs(n).replace('results reveal', n >= 5 ? 'results reveal many' : 'results reveal')}>${g.result.map((r, i) => `
        <li class="result-row" style="--i:${i}">
          <span class="place">${r.place ?? '✖'}</span><span class="avatar">${P(players, r.id)?.avatar ?? ''}</span>
          <span class="name">${esc(P(players, r.id)?.name ?? '')}</span>
          <span class="ms">${valOf(g, r, fmt)} <small class="muted">(${noteOf(g, r, fmt)})</small></span>
          <span class="pts ${r.pts ? 'plus' : ''}">+${r.pts}</span>
        </li>`).join('')}</ol>
    </section>`;
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const fmt = fmtIn(g);
  const { local, id } = pc;
  if (g.step === 'intro') return introPhone(hero(), L('Kucaš samo broj. Ne mora tačno — samo bliže od ostalih!', 'Just type a number. It doesn’t have to be exact — just closer than everyone else!'));
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.draft = {}; local.sent = null; }
  const cheer = reactBar(L('Navijaj:', 'Cheer:'));
  const badge = twistBadge(twistOf(g));
  // Online soba (bez TV-a): tačan odgovor (i prosek gomile) moraju da stoje na telefonu — i onome ko samo gleda.
  const shown = pc.state.online && g.step === 'reveal' && g.answer != null;
  const answerLine = () => `${L('Tačno', 'Answer')}: ${fmt(g.answer)}`;
  const avgLine = shown && g.avg != null ? `<p class="muted">👥 ${L('prosek', 'average')} ${fmt(Math.round(g.avg))}</p>` : '';
  if (!g.ids?.includes(id)) return `<section class="tap-zone intro"><div class="huge">👀</div><h2>${L('Gledaš ovu rundu', 'You’re watching this round')}</h2><p class="muted">${esc(g.question ?? '')}</p>${shown ? `<p>${answerLine()}</p>${avgLine}` : ''}${cheer}</section>`;
  if (g.step === 'guess') {
    const sentText = local.sent == null ? '✅' : typeof local.sent === 'object' ? `${fmt(local.sent.lo)}–${fmt(local.sent.hi)}` : fmt(local.sent);
    if (local.sent != null || g.guessed?.includes(id)) return `<section class="tap-zone intro"><div class="huge">🤞</div><h2>${sentText}</h2><p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>${timerPhone(g, local)}${cheer}</section>`;
    const form = g.tw === 'range' ? rangeForm(local) : textForm(local, { name: 'g-num', placeholder: L('Tvoja procena (broj)', 'Your guess'), button: L('Pošalji', 'Send'), max: 16, mode: 'decimal' });
    return `
      <section class="tap-zone talk-phone">
        ${badge}
        <h2>${esc(g.question)}</h2>${hintTag(g)}
        ${timerPhone(g, local)}
        ${local.bad === key ? `<p class="error">${g.tw === 'range' ? L('Upiši oba broja: od i do 🙂', 'Type both numbers: from and to 🙂') : L('Upiši broj (npr. 1500 ili 1,5) 🙂', 'Type a number (e.g. 1500 or 1.5) 🙂')}</p>` : ''}
        ${form}
      </section>`;
  }
  const r = g.result.find((x) => x.id === id);
  return `
    <section class="tap-zone result">
      <h2>${answerLine()}</h2>${avgLine}
      <p>${r ? `${L('Ti', 'You')}: ${valOf(g, r, fmt)}${r.out ? ` · ${noteOf(g, r, fmt)}` : ''}` : L('Nisi poslao/la procenu', 'You didn’t send a guess')}</p>
      <div class="b2-late" style="--late:${g.ms ?? 0}ms; --since:${since(local, 'closest-res', key)}">
        <div class="huge ${r?.place === 1 && r.pts ? 'closest-win' : ''}">${r?.place === 1 && r.pts ? `${targetArt('ouch')}<i class="dart">${dartArt()}</i>${sparks(12)}` : r?.pts ? '👌' : '🙈'}</div>
        ${r ? `<p class="pts-big">${r.place ? `${r.place}. · ` : ''}+${r.pts}</p>` : ''}
      </div>
    </section>`;
}

// ↔️ Opseg: dva polja (od, do) i jedno dugme.
function rangeForm(local) {
  const v = (name) => esc(local.draft?.[name] ?? '');
  return `
    <form class="game-form closest-range" data-form="g-range" autocomplete="off">
      <input name="g-lo" maxlength="16" placeholder="${L('od', 'from')}" value="${v('g-lo')}" inputmode="decimal" enterkeyhint="next">
      <span>–</span>
      <input name="g-hi" maxlength="16" placeholder="${L('do', 'to')}" value="${v('g-hi')}" inputmode="decimal" enterkeyhint="send">
      <button class="btn primary" type="submit">${L('Pošalji', 'Send')}</button>
    </form>`;
}

export function playerSubmit(pc, form) {
  const g = pc.state.game;
  if (g.step !== 'guess') return;
  const key = `${g.nonce}:${g.round}`;
  if (form.dataset.form === 'g-range') {
    const lo = (pc.local.draft?.['g-lo'] ?? '').trim();
    const hi = (pc.local.draft?.['g-hi'] ?? '').trim();
    // Enter u prvom polju: pređi na drugo.
    if (lo && !hi) { form.querySelector('[name="g-hi"]')?.focus(); return; }
    const a = parseNum(lo);
    const b = parseNum(hi);
    if (!Number.isFinite(a) || !Number.isFinite(b)) { pc.local.bad = key; pc.render(); return; }
    pc.local.draft['g-lo'] = '';
    pc.local.draft['g-hi'] = '';
    pc.local.sent = { lo: Math.min(a, b), hi: Math.max(a, b) };
    pc.send('guess', { nonce: g.nonce, round: g.round, lo, hi });
    pc.render();
    return;
  }
  if (form.dataset.form !== 'g-num') return;
  const raw = takeDraft(pc.local, 'g-num').trim();
  if (!raw) return;
  const n = parseNum(raw);
  if (!Number.isFinite(n)) { pc.local.bad = key; pc.render(); return; }
  pc.local.sent = n;
  pc.send('guess', { nonce: g.nonce, round: g.round, value: raw });
  pc.render();
}
