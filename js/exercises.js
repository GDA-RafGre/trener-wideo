// Definicje ćwiczeń. Chcesz inny próg? Zmień `good` (100% punktów) i `bad` (0 punktów).
// Progi to praktyczne wartości trenerskie, a nie normy medyczne.
//
// view:   side | front (front = z przodu lub z tyłu)
// signal: przebieg, po którym liczone są powtórzenia; turn: max/min = punkt zwrotny ruchu
// first:  która faza jest pierwsza: con (podnoszenie) czy ecc (opuszczanie)
// w = waga w ocenie, tag = obszar pod szczególną ochroną (ustawienia użytkownika)

const maxAt = (a, i, j) => { let k = i; for (let q = i; q <= j; q++) if (a[q] > a[k]) k = q; return [a[k], k]; };
const minAt = (a, i, j) => { let k = i; for (let q = i; q <= j; q++) if (a[q] < a[k]) k = q; return [a[k], k]; };
const absMax = (a, i, j) => { const [v, k] = maxAt(a.map(Math.abs), i, j); return [v, k]; };
const range = (a, i, j) => { const [h, k] = maxAt(a, i, j), [l] = minAt(a, i, j); return [h - l, k]; };
const drift = (a, i, j) => absMax(a.map(v => v - a[i]), i, j);

const lowering = (good, bad, w = 2) => ({
  id: 'ecc', label: 'Tempo opuszczania', unit: 's', w, good, bad, target: `min. ${String(good).replace('.', ',')} s`, phase: 'ecc',
  val: (M, r) => [r.tEcc, Math.round((r.ecc[0] + r.ecc[1]) / 2)],
  cue: 'Opuszczaj wolniej. Licz w głowie „dwadzieścia jeden, dwadzieścia dwa”.',
  why: 'W fazie opuszczania mięsień dostaje dużą część bodźca. Gdy ciężar spada, tracisz ten bodziec i obciążasz stawy.',
});
const hipsFirst = {
  id: 'hips', label: 'Biodra i barki razem', unit: '°', w: 3, good: 5, bad: 16, target: 'pochylenie rośnie o maks. 5°', tag: 'back', need: ['Sh', 'Hip'], seg: ['torso'],
  val: (M, r, C) => { // liczone od samego dołu, bo biodra uciekają, zanim kąt biodra zacznie się otwierać
    const s = r.con[0] <= r.p && r.con[1] <= r.p ? Math.max(r.v0, r.a - Math.round(C.fps * .5)) : r.p, e = Math.round(s + (r.con[1] - s) * .5);
    const [v, k] = maxAt(M.lean, s, e); return [v - M.lean[s], k]; },
  cue: 'Biodra uciekają w górę szybciej niż barki. Pchaj podłogę nogami i prowadź klatkę w górę razem z biodrami.',
  why: 'Gdy biodra idą pierwsze, ciężar przejmuje odcinek lędźwiowy zamiast nóg.',
};
const barClose = {
  id: 'bar', label: 'Sztanga blisko nóg', unit: 'cm', w: 2, good: 16, bad: 30, target: 'maks. 16 cm od środka stopy', tag: 'back', need: ['Wr', 'He', 'To'], seg: ['forearm'],
  val: (M, r, C) => C.oblique ? NaN : maxAt(M.barFoot, r.a, r.b), // pod skosem odległość w głąb jest zbyt niepewna
  cue: 'Prowadź sztangę tuż przy nogach. Napnij najszersze, jakbyś chciał zgiąć gryf wokół piszczeli.',
  why: 'Każdy centymetr od środka stopy wydłuża ramię siły działające na lędźwie.',
};
const lumbar = 'Zaokrąglenie lędźwi: 33 punkty nie obejmują kręgosłupa, więc aplikacja tego nie zmierzy. Obejrzyj dolną pozycję w stop-klatce.';

const elbowLock = (id, label, at, good = 160, bad = 138, w = 1.5) => ({
  id, label, unit: '°', w, good, bad, target: `min. ${good}°`, need: ['Sh', 'El', 'Wr'], seg: ['upperarm', 'forearm'],
  val: (M, r) => at === 'p' ? maxAt(M.elbow, r.h0, r.h1) : maxAt(M.elbow, r.b, r.b),
  cue: 'Kończ powtórzenie prawie wyprostowanymi łokciami, bez agresywnego przeprostu.',
  why: 'Pełny zakres daje większy bodziec i sprawia, że serie da się ze sobą porównać.',
});
// pozycja wyjściowa: lepsza z dwóch granic powtórzenia, z małym zapasem po bokach
const atEnds = (a, r, pick) => { const s = [Math.max(0, r.a - 4), r.a], e = [r.b, Math.min(a.length - 1, r.b + 4)]; const p = pick(a, ...s), q = pick(a, ...e); return pick === maxAt ? (p[0] > q[0] ? p : q) : (p[0] < q[0] ? p : q); };
const stretch = (good = 155, bad = 130, w = 2) => ({
  id: 'stretch', label: 'Pełny wyprost na dole', unit: '°', w, good, bad, target: `min. ${good}°`, need: ['Sh', 'El', 'Wr'], seg: ['upperarm', 'forearm'],
  val: (M, r) => atEnds(M.elbow, r, maxAt),
  cue: 'Opuść do pełnego rozciągnięcia i dopiero wtedy zacznij następne powtórzenie.',
  why: 'Praca w rozciągnięciu to najcenniejsza część zakresu dla przyrostu mięśni.',
});

const L = {
  knee: { k: 'knee', label: 'Kolano', at: 'Kn' }, hip: { k: 'hip', label: 'Biodro', at: 'Hip' }, elbow: { k: 'elbow', label: 'Łokieć', at: 'El' },
  lean: { k: 'lean', label: 'Tułów od pionu', at: 'Sh' }, arm: { k: 'armSwing', label: 'Ramię względem tułowia', at: 'Sh' },
};
const LR = (k, name, at) => [{ k: 'l' + k, label: name + ' lewy', at: 'l' + at }, { k: 'r' + k, label: name + ' prawy', at: 'r' + at }];
const shoulders = { k: 'shLevel', label: 'Barki, różnica wysokości', unit: 'cm', at: 'lSh' };

export const EXERCISES = {
  squat: {
    name: 'Przysiad', group: 'Nogi', view: 'side', signal: 'knee', turn: 'min', first: 'ecc', minRom: 40, track: 'shoulder', turnName: 'dół',
    live: [L.knee, L.hip, L.lean], manual: lumbar,
    checks: [
      { id: 'depth', label: 'Głębokość', unit: '°', w: 3, good: 8, bad: 32, target: 'udo maks. 8° nad poziomem', need: ['Hip', 'Kn'], seg: ['thigh'], val: (M, r) => minAt(M.thigh, r.h0, r.h1), cue: 'Zejdź niżej, aż biodro zrówna się z kolanem. Jeśli nie możesz, zmniejsz ciężar albo podłóż coś pod pięty.', why: 'Przy udzie równolegle do podłogi pracuje pełny zakres czworogłowych i pośladków.' },
      { id: 'lean', label: 'Pochylenie tułowia', unit: '°', w: 2, good: 45, bad: 62, target: 'maks. 45°', tag: 'back', need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => maxAt(M.lean, r.a, r.b), cue: 'Trzymaj klatkę wyżej: łokcie pod gryf, napięty brzuch, kolana aktywnie do przodu.', why: 'Mocny opad przenosi pracę z nóg na odcinek lędźwiowy.' },
      hipsFirst,
      { id: 'heel', label: 'Pięty na ziemi', unit: 'cm', w: 1.5, good: 2.5, bad: 7, target: 'maks. 2,5 cm', need: ['He'], seg: ['foot'], val: (M, r) => { const [v, k] = maxAt(M.heel, r.a, r.b); return [v - M.heel[r.a], k]; }, cue: 'Dociskaj całą stopę: pięta, duży i mały palec. Pracuj nad mobilnością kostek.', why: 'Gdy pięta się odrywa, środek ciężkości ucieka na palce i kolana.' },
      { id: 'top', label: 'Wyprost na górze', unit: '°', w: 1, good: 163, bad: 145, target: 'min. 163°', need: ['Hip', 'Kn', 'An'], seg: ['thigh', 'shin'], val: (M, r) => atEnds(M.knee, r, maxAt), cue: 'Wstań do końca i dociśnij pośladki, zanim zaczniesz kolejne powtórzenie.', why: 'Każde powtórzenie zaczyna się wtedy z tej samej, stabilnej pozycji.' },
      lowering(1.5, .7),
    ],
  },
  squat_front: {
    name: 'Przysiad: symetria', group: 'Nogi', view: 'front', signal: 'hipOverAnkle', turn: 'min', first: 'ecc', minRom: 18, track: 'hip', turnName: 'dół',
    live: [{ k: 'kneeRatio', label: 'Rozstaw kolan do kostek', unit: '×', at: 'lKn' }, { k: 'hipShift', label: 'Biodra w bok', unit: 'cm', at: 'lHip' }, shoulders],
    checks: [
      { id: 'valgus', label: 'Kolana nad stopami', unit: '×', w: 3, good: 1, bad: .7, target: 'kolana nie węziej niż kostki', both: true, need: ['Kn', 'An'], seg: ['thigh', 'shin'], val: (M, r) => minAt(M.kneeRatio, r.h0, r.con[1]), cue: 'Wypychaj kolana na zewnątrz, w linii z palcami stóp, zwłaszcza gdy ruszasz z dołu.', why: 'Kolana schodzące do środka to przeciążenie stawu i utrata siły z pośladków.' },
      { id: 'shift', label: 'Biodra centralnie', unit: 'cm', w: 3, good: 3, bad: 8, target: 'maks. 3 cm w bok', tag: 'back', both: true, need: ['Hip', 'An'], seg: ['pelvis'], val: (M, r) => drift(M.hipShift, r.a, r.b), cue: 'Rozłóż ciężar równo na obie stopy. Zrób serię z pauzą na dole i pilnuj środka.', why: 'Uciekanie bioder na jedną stronę dokłada obciążenia jednej stronie lędźwi.' },
      { id: 'sh', label: 'Barki w poziomie', unit: 'cm', w: 1.5, good: 3, bad: 8, target: 'maks. 3 cm różnicy', both: true, need: ['Sh'], seg: ['shoulders'], val: (M, r) => absMax(M.shLevel, r.a, r.b), cue: 'Ustaw gryf dokładnie na środku pleców i chwyć go symetrycznie.', why: 'Przechylony gryf to nierówne obciążenie obu stron.' },
      lowering(1.5, .7),
    ],
  },
  bss: {
    name: 'Przysiad bułgarski', group: 'Nogi', view: 'side', frontLeg: true, signal: 'knee', turn: 'min', first: 'ecc', minRom: 35, track: 'shoulder', turnName: 'dół',
    live: [L.knee, L.hip, L.lean],
    checks: [
      { id: 'depth', label: 'Głębokość', unit: '°', w: 3, good: 98, bad: 125, target: 'kolano maks. 98°', need: ['Hip', 'Kn', 'An'], seg: ['thigh', 'shin'], val: (M, r) => minAt(M.knee, r.h0, r.h1), cue: 'Zejdź, aż udo przedniej nogi będzie równolegle do podłogi.', why: 'Dolna część zakresu najmocniej obciąża pośladek i czworogłowy.' },
      { id: 'lean', label: 'Stabilny tułów', unit: '°', w: 2, good: 12, bad: 28, target: 'zmiana maks. 12°', tag: 'back', need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => range(M.lean, r.a, r.b), cue: 'Ustal pochylenie na starcie i utrzymaj je przez całe powtórzenie.', why: 'Kiwanie tułowiem odbiera pracę nodze.' },
      { id: 'top', label: 'Wyprost na górze', unit: '°', w: 1, good: 155, bad: 135, target: 'min. 155°', need: ['Hip', 'Kn', 'An'], seg: ['thigh', 'shin'], val: (M, r) => atEnds(M.knee, r, maxAt), cue: 'Wróć prawie do pełnego wyprostu przedniej nogi.', why: 'Pełny zakres w każdym powtórzeniu.' },
      lowering(1.5, .7),
    ],
  },
  deadlift: {
    name: 'Martwy ciąg', group: 'Zawias biodrowy', view: 'side', signal: 'hip', turn: 'max', first: 'con', minRom: 35, track: 'wrist', turnName: 'góra',
    live: [L.hip, L.knee, L.lean], manual: lumbar,
    checks: [
      hipsFirst, barClose,
      { id: 'lock', label: 'Wyprost na górze', unit: '°', w: 2, good: 168, bad: 150, target: 'min. 168°', need: ['Sh', 'Hip', 'Kn'], seg: ['torso', 'thigh'], val: (M, r) => maxAt(M.hip, r.h0, r.h1), cue: 'Dokończ ruch: wypchnij biodra do gryfu i ściśnij pośladki.', why: 'Niedokończony wyprost to pominięta praca pośladków.' },
      { id: 'hyper', label: 'Bez odchylania się do tyłu', unit: '°', w: 2, good: 6, bad: 16, target: 'maks. 6° do tyłu', tag: 'back', need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => { const [v, k] = minAt(M.lean, r.h0, r.h1); return [Math.max(0, -v), k]; }, cue: 'Na górze stań prosto. Żebra w dół, bez wyginania lędźwi.', why: 'Przeprost pod obciążeniem ściska tylną część kręgosłupa lędźwiowego.' },
      lowering(1, .4, 1.5),
    ],
  },
  deadlift_back: {
    name: 'Martwy ciąg: symetria', group: 'Zawias biodrowy', view: 'front', signal: 'shOverAnkle', turn: 'max', first: 'con', minRom: 18, track: 'wrist', turnName: 'góra',
    live: [{ k: 'hipShift', label: 'Biodra w bok', unit: 'cm', at: 'lHip' }, { k: 'hipLevel', label: 'Miednica, różnica wysokości', unit: 'cm', at: 'rHip' }, shoulders],
    checks: [
      { id: 'shift', label: 'Biodra centralnie', unit: 'cm', w: 3, good: 3, bad: 8, target: 'maks. 3 cm w bok', tag: 'back', both: true, need: ['Hip', 'An'], seg: ['pelvis'], val: (M, r) => drift(M.hipShift, r.a, r.b), cue: 'Pchaj podłogę obiema nogami tak samo mocno. Zmniejsz ciężar, jeśli biodra uciekają zawsze w tę samą stronę.', why: 'Przesunięcie bioder oznacza, że jedna strona lędźwi przejmuje więcej.' },
      { id: 'pelvis', label: 'Miednica w poziomie', unit: 'cm', w: 2, good: 2.5, bad: 6, target: 'maks. 2,5 cm różnicy', tag: 'back', both: true, need: ['Hip'], seg: ['pelvis'], val: (M, r) => absMax(M.hipLevel, r.h0, r.h1), cue: 'Na górze ściśnij oba pośladki równo i nie przysiadaj na jednej nodze.', why: 'Przechył miednicy w wyproście drażni czworoboczny lędźwi.' },
      { id: 'sh', label: 'Barki w poziomie', unit: 'cm', w: 2, good: 3, bad: 8, target: 'maks. 3 cm różnicy', both: true, need: ['Sh'], seg: ['shoulders'], val: (M, r) => absMax(M.shLevel, r.a, r.b), cue: 'Chwyć gryf symetrycznie i napnij obie strony pleców, zanim oderwiesz sztangę.', why: 'Skręt tułowia pod obciążeniem to najczęstszy początek problemów z plecami.' },
      lowering(1, .4, 1),
    ],
  },
  rdl: {
    name: 'Rumuński martwy ciąg', group: 'Zawias biodrowy', view: 'side', signal: 'hip', turn: 'min', first: 'ecc', minRom: 35, track: 'wrist', turnName: 'dół',
    live: [L.hip, L.knee, L.lean], manual: lumbar,
    checks: [
      { id: 'hinge', label: 'Głębokość zawiasu', unit: '°', w: 2.5, good: 62, bad: 38, target: 'tułów min. 62° od pionu', need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => maxAt(M.lean, r.h0, r.h1), cue: 'Cofaj biodra dalej, aż poczujesz wyraźne rozciąganie tyłu uda. Zatrzymaj się, zanim zaokrąglą się lędźwie.', why: 'Rozciągnięcie dwugłowych pod obciążeniem to cel tego ćwiczenia.' },
      { id: 'knee', label: 'Miękkie, nieruchome kolana', unit: '°', w: 2, good: 138, bad: 112, target: 'min. 138° na dole', need: ['Hip', 'Kn', 'An'], seg: ['thigh', 'shin'], val: (M, r) => minAt(M.knee, r.a, r.b), cue: 'Ugnij kolana lekko na starcie i nie pogłębiaj ugięcia. Ruch robią biodra.', why: 'Gdy kolana się uginają, ćwiczenie zmienia się w przysiad, a tył uda odpoczywa.' },
      barClose,
      { id: 'lock', label: 'Wyprost na górze', unit: '°', w: 1, good: 166, bad: 148, target: 'min. 166°', need: ['Sh', 'Hip', 'Kn'], seg: ['torso', 'thigh'], val: (M, r) => atEnds(M.hip, r, maxAt), cue: 'Wróć do pełnego wyprostu bioder i ściśnij pośladki.', why: 'Domykasz pracę pośladków.' },
      lowering(2, .9),
    ],
  },
  hipthrust: {
    name: 'Hip thrust', group: 'Zawias biodrowy', view: 'side', signal: 'hip', turn: 'max', first: 'con', minRom: 28, track: 'hip', turnName: 'góra',
    live: [L.hip, L.knee, { k: 'shin', label: 'Piszczel od pionu', at: 'An' }],
    checks: [
      { id: 'lock', label: 'Pełny wyprost bioder', unit: '°', w: 3, good: 168, bad: 148, target: 'min. 168°', need: ['Sh', 'Hip', 'Kn'], seg: ['torso', 'thigh'], val: (M, r) => maxAt(M.hip, r.h0, r.h1), cue: 'Dopchnij biodra, aż tułów i uda utworzą linię prostą. Broda do klatki.', why: 'Ostatnie stopnie wyprostu najmocniej angażują pośladki.' },
      { id: 'shin', label: 'Pionowe piszczele', unit: '°', w: 1.5, good: 12, bad: 28, target: 'maks. 12° na górze', need: ['Kn', 'An'], seg: ['shin'], val: (M, r) => [Math.abs(M.shin[r.p]), r.p], cue: 'Przesuń stopy tak, by na górze piszczele stały pionowo.', why: 'Stopy za daleko obciążają dwugłowe, za blisko czworogłowe.' },
      { id: 'hold', label: 'Zatrzymanie na górze', unit: 's', w: 1.5, good: .6, bad: .15, target: 'min. 0,6 s', val: (M, r) => r.tHold, cue: 'Zatrzymaj się na sekundę na górze z mocno ściśniętymi pośladkami.', why: 'Pauza usuwa rozpęd z ruchu.' },
      lowering(1.2, .6, 1.5),
    ],
  },
  bench: {
    name: 'Wyciskanie leżąc', group: 'Pchanie', view: 'side', lying: true, signal: 'elbow', turn: 'min', first: 'ecc', minRom: 40, track: 'wrist', turnName: 'dół',
    live: [L.elbow, { k: 'forearm', label: 'Przedramię od pionu', at: 'Wr' }],
    manual: 'Ustawienie łokci względem tułowia (ok. 45–70°) oceń na nagraniu od strony głowy. Z boku nie da się tego zmierzyć.',
    checks: [
      { id: 'depth', label: 'Zakres na dole', unit: '°', w: 3, good: 92, bad: 115, target: 'łokieć maks. 92°', need: ['Sh', 'El', 'Wr'], seg: ['upperarm', 'forearm'], val: (M, r) => minAt(M.elbow, r.h0, r.h1), cue: 'Opuść gryf do kontaktu z klatką, bez odbijania.', why: 'Dolna część zakresu najmocniej rozciąga klatkę piersiową.' },
      elbowLock('lock', 'Wyprost na górze', 'b', 158, 135),
      { id: 'forearm', label: 'Pionowe przedramię', unit: '°', w: 2, good: 14, bad: 32, target: 'maks. 14° na dole', tag: 'elbow', need: ['El', 'Wr'], seg: ['forearm'], val: (M, r, C) => C.oblique ? NaN : [Math.abs(M.forearm[r.p]), r.p], cue: 'Na dole nadgarstek ma być dokładnie nad łokciem. Popraw szerokość chwytu albo tor gryfu.', why: 'Skośne przedramię zabiera siłę i przeciąża łokieć oraz bark.' },
      { id: 'pause', label: 'Kontrola na dole', unit: 's', w: 1, good: .25, bad: .08, target: 'min. 0,25 s', val: (M, r) => r.tHold, cue: 'Dotknij klatki, zatrzymaj na moment i dopiero wyciskaj.', why: 'Odbicie od klatki maskuje prawdziwą siłę.' },
      lowering(1.5, .7),
    ],
  },
  ohp: {
    name: 'Wyciskanie nad głowę', group: 'Pchanie', view: 'side', signal: 'elbow', turn: 'max', first: 'con', minRom: 45, track: 'wrist', turnName: 'góra',
    live: [L.elbow, L.lean, { k: 'wristOverShoulder', label: 'Gryf od linii barku', unit: 'cm', at: 'Wr' }],
    checks: [
      { id: 'back', label: 'Tułów bez odchylania', unit: '°', w: 3, good: 9, bad: 22, target: 'maks. 9° do tyłu', tag: 'back', need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => { const [v, k] = minAt(M.lean, r.a, r.b); return [Math.max(0, -v), k]; }, cue: 'Ściśnij pośladki i brzuch, żebra w dół. Głowa wraca pod gryf, gdy mija czoło.', why: 'Odchylanie się zamienia ćwiczenie w wyciskanie skośne i ściska lędźwie.' },
      elbowLock('lock', 'Wyprost na górze', 'p', 163, 143, 2),
      { id: 'over', label: 'Gryf nad barkami', unit: 'cm', w: 2, good: 9, bad: 20, target: 'maks. 9 cm od linii barku', need: ['Sh', 'Wr'], seg: ['upperarm', 'forearm'], val: (M, r) => [M.wristOverShoulder[r.p], r.p], cue: 'Na górze gryf ma być nad barkami i środkiem stopy, a uszy przed ramionami.', why: 'Gryf z przodu męczy bark i ciągnie lędźwie.' },
      { id: 'legs', label: 'Bez pomocy nóg', unit: '°', w: 1.5, good: 163, bad: 145, target: 'kolano min. 163°', need: ['Hip', 'Kn', 'An'], seg: ['thigh', 'shin'], val: (M, r) => minAt(M.knee, ...r.con), cue: 'Zablokuj kolana i napnij uda. Jeśli musisz pomóc nogami, zmniejsz ciężar.', why: 'Wybicie z nóg to już inne ćwiczenie (push press).' },
      lowering(1.2, .6, 1.5),
    ],
  },
  pushup: {
    name: 'Pompki', group: 'Pchanie', view: 'side', lying: true, signal: 'elbow', turn: 'min', first: 'ecc', minRom: 40, track: 'shoulder', turnName: 'dół',
    live: [L.elbow, { k: 'bodyline', label: 'Linia ciała', at: 'Hip' }],
    checks: [
      { id: 'depth', label: 'Głębokość', unit: '°', w: 3, good: 92, bad: 118, target: 'łokieć maks. 92°', need: ['Sh', 'El', 'Wr'], seg: ['upperarm', 'forearm'], val: (M, r) => minAt(M.elbow, r.h0, r.h1), cue: 'Zejdź klatką tuż nad podłogę.', why: 'Dolna część zakresu najmocniej buduje klatkę.' },
      { id: 'line', label: 'Prosta linia ciała', unit: '°', w: 3, good: 166, bad: 148, target: 'min. 166°', tag: 'back', need: ['Sh', 'Hip', 'An'], seg: ['torso', 'thigh'], val: (M, r) => minAt(M.bodyline, r.a, r.b), cue: 'Napnij brzuch i pośladki. Głowa, biodra i pięty w jednej linii.', why: 'Opadające biodra obciążają lędźwie.' },
      elbowLock('lock', 'Wyprost na górze', 'b', 158, 135),
      lowering(1.2, .6, 1.5),
    ],
  },
  row: {
    name: 'Wiosłowanie', group: 'Ciągnięcie', view: 'side', signal: 'elbow', turn: 'min', first: 'con', minRom: 35, track: 'wrist', turnName: 'góra',
    live: [L.elbow, L.lean, { k: 'elbowFwd', label: 'Łokieć przed tułowiem', unit: 'cm', at: 'El' }], manual: lumbar,
    checks: [
      { id: 'swing', label: 'Nieruchomy tułów', unit: '°', w: 3, good: 9, bad: 24, target: 'zmiana maks. 9°', tag: 'back', need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => range(M.lean, r.a, r.b), cue: 'Ustaw tułów i go zablokuj. Jeśli musisz szarpać, zmniejsz ciężar.', why: 'Szarpanie zabiera pracę plecom i obciąża lędźwie.' },
      { id: 'squeeze', label: 'Łokieć za linię pleców', unit: 'cm', w: 2.5, good: 1, bad: 13, target: 'maks. 1 cm przed tułowiem', need: ['Sh', 'El', 'Hip'], seg: ['upperarm'], val: (M, r) => minAt(M.elbowFwd, r.h0, r.h1), cue: 'Prowadź łokieć do biodra i ściągnij łopatkę na końcu ruchu.', why: 'Końcówka ruchu angażuje środek pleców.' },
      { id: 'bent', label: 'Pochylenie tułowia', unit: '°', w: 1, good: 45, bad: 22, target: 'min. 45° od pionu', need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => [M.lean[r.p], r.p], cue: 'Pochyl się mocniej z biodra, z prostymi plecami.', why: 'Przy zbyt pionowym tułowiu pracują głównie kaptury.' },
      stretch(152, 128, 2), lowering(1.2, .6),
    ],
  },
  ...Object.fromEntries([['pullup', 'Podciąganie'], ['pulldown', 'Ściąganie drążka']].map(([id, name]) => [id, {
    name, group: 'Ciągnięcie', view: 'front', signal: 'elbowAvg', turn: 'min', first: 'con', minRom: 40, track: id === 'pullup' ? 'shoulder' : 'wrist', turnName: id === 'pullup' ? 'góra' : 'dół',
    live: [...LR('Elbow', 'Łokieć', 'El'), shoulders],
    checks: [
      id === 'pullup'
        ? { id: 'top', label: 'Broda nad drążek', unit: 'cm', w: 3, good: -5, bad: -20, target: 'nos maks. 5 cm pod dłońmi', both: true, need: ['Wr'], seg: ['upperarm', 'forearm'], val: (M, r) => maxAt(M.chinOverHands, r.h0, r.h1), cue: 'Dociągnij klatkę do drążka, prowadząc łokcie w dół do kieszeni.', why: 'Górna część zakresu domyka pracę najszerszych.' }
        : { id: 'top', label: 'Drążek do klatki', unit: 'cm', w: 3, good: 8, bad: -8, target: 'dłonie min. 8 cm pod nosem', both: true, need: ['Wr'], seg: ['upperarm', 'forearm'], val: (M, r) => maxAt(M.chinOverHands, r.h0, r.h1), cue: 'Ściągnij drążek do górnej części klatki, łokcie w dół.', why: 'Pełny zakres domyka pracę najszerszych.' },
      { ...stretch(155, 130, 2.5), both: true, label: id === 'pullup' ? 'Pełny zwis' : 'Pełny wyprost na górze', val: (M, r) => atEnds(M.elbowAvg, r, maxAt), cue: 'Wróć do prawie prostych rąk i pozwól łopatkom się unieść.' },
      { id: 'sym', label: 'Ręce równo', unit: '°', w: 2, good: 10, bad: 28, target: 'maks. 10° różnicy', tag: 'elbow', both: true, need: ['Sh', 'El', 'Wr'], seg: ['upperarm', 'forearm'], val: (M, r) => [Math.abs(M.lElbow[r.p] - M.rElbow[r.p]), r.p], cue: 'Ciągnij obiema stronami tak samo. Sprawdź, czy chwyt jest symetryczny.', why: 'Dominacja jednej strony utrwala dysproporcję pleców.' },
      { id: 'swing', label: 'Bez bujania', unit: 'cm', w: 2, good: 6, bad: 18, target: 'biodra maks. 6 cm w bok', tag: 'back', both: true, need: ['Hip'], seg: ['torso', 'pelvis'], val: (M, r) => range(M.midHipX, r.a, r.b), cue: 'Napnij brzuch i pośladki przed ruchem, odczekaj, aż ciało się uspokoi.', why: 'Rozpęd zastępuje pracę mięśni.' },
      lowering(1.5, .7),
    ],
  }])),
  curl: {
    name: 'Uginanie ramion', group: 'Ramiona i barki', view: 'side', signal: 'elbow', turn: 'min', first: 'con', minRom: 50, track: 'wrist', turnName: 'góra',
    live: [L.elbow, L.arm, L.lean],
    checks: [
      { id: 'pin', label: 'Łokieć przy tułowiu', unit: '°', w: 2.5, good: 20, bad: 45, target: 'ramię maks. 20° ruchu', tag: 'elbow', need: ['Sh', 'El', 'Hip'], seg: ['upperarm'], val: (M, r) => range(M.armSwing, r.a, r.b), cue: 'Przyklej łokieć do boku. Porusza się tylko przedramię.', why: 'Wysuwanie łokcia przenosi pracę na przedni bark.' },
      { id: 'swing', label: 'Bez bujania tułowiem', unit: '°', w: 2.5, good: 7, bad: 18, target: 'maks. 7°', tag: 'back', need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => range(M.lean, r.a, r.b), cue: 'Napnij brzuch i pośladki. Jeśli się bujasz, zmniejsz ciężar albo oprzyj plecy o ścianę.', why: 'Rozpęd odciąża biceps i obciąża lędźwie.' },
      { id: 'top', label: 'Pełne ugięcie', unit: '°', w: 1.5, good: 58, bad: 85, target: 'maks. 58°', need: ['Sh', 'El', 'Wr'], seg: ['forearm'], val: (M, r) => minAt(M.elbow, r.h0, r.h1), cue: 'Dociągnij ciężar do góry i ściśnij biceps.', why: 'Pełny zakres to pełne napięcie bicepsa.' },
      stretch(150, 125, 2),
      { id: 'hold', label: 'Spięcie na górze', unit: 's', w: 1, good: .35, bad: .08, target: 'min. 0,35 s', val: (M, r) => r.tHold, cue: 'Zatrzymaj ruch na górze na ułamek sekundy.', why: 'Pauza usuwa rozpęd.' },
      lowering(2, .7, 2.5),
    ],
  },
  lateral: {
    name: 'Wznosy bokiem', group: 'Ramiona i barki', view: 'front', signal: 'abdAvg', turn: 'max', first: 'con', minRom: 35, track: 'wrist', turnName: 'góra',
    live: [...LR('Abd', 'Bark', 'Sh'), { k: 'sway', label: 'Tułów w bok', at: 'lHip' }],
    checks: [
      { id: 'height', label: 'Wysokość ramion', unit: '°', w: 3, good: 78, bad: 55, target: 'min. 78°', both: true, need: ['Sh', 'El'], seg: ['upperarm'], val: (M, r) => maxAt(M.abdAvg, r.h0, r.h1), cue: 'Unieś łokcie do wysokości barków.', why: 'Boczny akton barku pracuje najmocniej blisko poziomu.' },
      { id: 'over', label: 'Nie za wysoko', unit: '°', w: 1.5, good: 100, bad: 120, target: 'maks. 100°', both: true, need: ['Sh', 'El'], seg: ['upperarm'], val: (M, r) => maxAt(M.abdAvg, r.h0, r.h1), cue: 'Zatrzymaj się na wysokości barków.', why: 'Wyżej pracę przejmują kaptury.' },
      { id: 'sym', label: 'Ręce równo', unit: '°', w: 2, good: 8, bad: 22, target: 'maks. 8° różnicy', both: true, need: ['Sh', 'El'], seg: ['upperarm'], val: (M, r) => [Math.abs(M.lAbd[r.p] - M.rAbd[r.p]), r.p], cue: 'Prowadź obie ręce na tę samą wysokość.', why: 'Wyrównujesz siłę obu barków.' },
      { id: 'shrug', label: 'Bez unoszenia barków', unit: 'cm', w: 2, good: 2.5, bad: 7, target: 'maks. 2,5 cm', both: true, need: ['Sh', 'Ear'], seg: ['shoulders'], val: (M, r) => { const [v, k] = minAt(M.earShoulder, r.a, r.b); return [M.earShoulder[r.a] - v, k]; }, cue: 'Trzymaj barki daleko od uszu i prowadź ruch łokciem na zewnątrz.', why: 'Unoszenie barków włącza kaptury zamiast bocznego aktonu.' },
      { id: 'sway', label: 'Stabilny tułów', unit: '°', w: 1.5, good: 4, bad: 11, target: 'maks. 4°', tag: 'back', both: true, need: ['Sh', 'Hip'], seg: ['torso'], val: (M, r) => range(M.sway, r.a, r.b), cue: 'Stań stabilnie i nie zarzucaj ciężaru.', why: 'Zarzucanie odbiera pracę barkom.' },
      lowering(1.5, .7),
    ],
  },
};
for (const [id, e] of Object.entries(EXERCISES)) e.id = id;
