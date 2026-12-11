// Fase 2: journaler, skjemaer (sjekklister, opplæring, avvik), filer.
const SCHEMA2 = `
CREATE TABLE IF NOT EXISTS areas (            -- avdelinger, tunneler og skifter
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'veksthus' CHECK (kind IN ('veksthus','tunnel','ute')),
  company TEXT,
  daa REAL,
  crop TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  stored TEXT NOT NULL,
  uploaded_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (         -- plantevernmidler og nyttedyr (stoffkartotek)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'kjemisk' CHECK (kind IN ('kjemisk','biologisk','vekstregulering','annet')),
  reg_no TEXT,
  ingredient TEXT,
  phi_days INTEGER,                           -- sperrefrist i dager
  note TEXT,
  datasheet_id INTEGER REFERENCES files(id),
  label_id INTEGER REFERENCES files(id),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS spray_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  area_id INTEGER REFERENCES areas(id),
  crop TEXT,
  pest TEXT,
  product_id INTEGER REFERENCES products(id),
  product_text TEXT,
  dose TEXT,
  liquid_l REAL,
  phi_days INTEGER,
  harvest_ok TEXT,
  bio_assessment TEXT,
  note TEXT,
  photo_ids TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fert_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'stamlosning' CHECK (kind IN ('stamlosning','ute')),
  valid_from TEXT,
  valid_to TEXT,
  file_id INTEGER REFERENCES files(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fert_plan_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL REFERENCES fert_plans(id) ON DELETE CASCADE,
  label TEXT NOT NULL,                        -- f.eks. "Kar A" eller "Myra N – vår"
  details TEXT,                               -- oppskrift / produkter og mengder
  area_id INTEGER REFERENCES areas(id),
  product TEXT,
  kg_per_daa REAL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS fert_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  plan_item_id INTEGER REFERENCES fert_plan_items(id),
  recipe TEXT,                                -- oppskriften slik den var da (kopi)
  manual_text TEXT,
  area_id INTEGER REFERENCES areas(id),
  ec REAL,
  ph REAL,
  total_kg REAL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  type TEXT NOT NULL,
  area_id INTEGER REFERENCES areas(id),
  crop TEXT,
  lab TEXT,
  ref TEXT,
  file_id INTEGER REFERENCES files(id),
  values_json TEXT,
  note TEXT,
  user_id INTEGER REFERENCES users(id),
  source TEXT,                                -- 'manuell' eller 'sjekkliste:<id>'
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS form_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('sjekkliste','opplaering','avvik')),
  title_no TEXT NOT NULL,
  title_en TEXT NOT NULL,
  intro_no TEXT,
  intro_en TEXT,
  fields_json TEXT NOT NULL,
  frequency TEXT,
  valid_months INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS form_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL REFERENCES form_templates(id),
  template_title TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  subject_user_id INTEGER REFERENCES users(id),  -- den som ble lært opp (opplæring)
  data_json TEXT NOT NULL,
  fields_json TEXT NOT NULL,                     -- feltene slik malen var ved innsending
  flagged INTEGER NOT NULL DEFAULT 0,
  status TEXT,                                   -- avvik: apen | under_arbeid | lukket
  handled_by INTEGER REFERENCES users(id),
  handled_note TEXT,
  handled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_subm_tpl ON form_submissions(template_id, created_at);
`;

// ---------- Startdata ----------
const yn = (id, no, en, extra = {}) => ({ id, type: 'yesno', label_no: no, label_en: en, required: true, ...extra });
const ch = (id, no, en, optsNo, optsEn, extra = {}) => ({ id, type: 'choice', label_no: no, label_en: en, options_no: optsNo, options_en: optsEn, required: true, ...extra });
const tx = (id, no, en, extra = {}) => ({ id, type: 'text', label_no: no, label_en: en, ...extra });
const lt = (id, no, en, extra = {}) => ({ id, type: 'longtext', label_no: no, label_en: en, ...extra });
const nu = (id, no, en, extra = {}) => ({ id, type: 'number', label_no: no, label_en: en, ...extra });
const ph = (id, no, en, extra = {}) => ({ id, type: 'photo', label_no: no, label_en: en, ...extra });
const dt = (id, no, en, extra = {}) => ({ id, type: 'date', label_no: no, label_en: en, required: true, ...extra });
const sig = (id, no, en) => ({ id, type: 'signature', label_no: no, label_en: en, required: true });
const usr = (id, no, en) => ({ id, type: 'user', label_no: no, label_en: en, required: true });

const machineQuestions = (machinesNo, machinesEn, extraUse) => [
  ch('maskin', 'Hvilken maskin gjelder opplæringen?', 'Which machine is the training for?', machinesNo, machinesEn),
  usr('trener', 'Hvem gir deg opplæring?', 'Who is training you?'),
  yn('fungerer', 'Vet du hvordan maskinen fungerer?', 'Do you know how to operate the machine?'),
  ...(extraUse ? [lt('egnet', 'Gi eksempler på når maskinen er egnet til bruk', 'Give examples of when the machine is suitable', { required: true })] : []),
  yn('vedlikehold', 'Vet du hvordan maskinen vedlikeholdes og kontrolleres?', 'Do you know how to maintain and check the machine?'),
  lt('vedlikehold_eks', 'Gi eksempler på vedlikeholdsoppgaver', 'Give examples of maintenance tasks', { required: true }),
  yn('farer', 'Vet du hva som er farlig med denne maskinen?', 'Do you know the dangers of this machine?'),
  lt('farer_eks', 'Gi eksempler på hva som er farlig', 'Give examples of what is dangerous', { required: !!extraUse }),
  ch('sertifikat', 'Har du sertifikat/bevis for denne typen maskin?', 'Do you have a licence for this type of machine?', ['Ja', 'Nei', 'Ikke relevant'], ['Yes', 'No', 'Not relevant']),
  ch('erfaring', 'Har du brukt en slik maskin før?', 'Have you used this type of machine before?', ['Ja, mange ganger', 'Ja, men bare noen få ganger', 'Nei, aldri'], ['Yes, many times', 'Yes, but only a few times', 'No, never']),
  dt('dato', 'Dato for opplæring', 'Date of training'),
  sig('sign_elev', 'Din signatur', 'Your signature'),
  sig('sign_trener', 'Signatur fra den som gir opplæring', "Trainer's signature"),
];

const TEMPLATES = [
  {
    kind: 'opplaering', title_no: 'Dokumentert opplæring – små maskiner', title_en: 'Documented training – small machines', valid_months: null,
    intro_no: 'Én maskin per registrering. Registrer flere ganger for flere maskiner.',
    intro_en: 'One machine per registration. Register several times for several machines.',
    fields: machineQuestions(
      ['Motorsag (Jonsered, Husqvarna, Stihl)', 'Pottemaskin', 'Strikkemaskin', 'Sprøyte (Wanjet)'],
      ['Chain saw (Jonsered, Husqvarna, Stihl)', 'Potting machine', 'Binding machine', 'Sprayer (Wanjet)'], false),
  },
  {
    kind: 'opplaering', title_no: 'Dokumentert opplæring – store maskiner', title_en: 'Documented training – large machines',
    intro_no: 'Én maskin per registrering. Registrer flere ganger for flere maskiner.',
    intro_en: 'One machine per registration. Register several times for several machines.',
    fields: machineQuestions(
      ['Traktor (Fendt 211)', 'Gravemaskin (Cat 308)', 'Minilaster (Thaler 2320)', 'Bedfres', 'Plog', 'Traktortilhenger', 'Biltilhenger'],
      ['Tractor (Fendt 211)', 'Excavator (Cat 308)', 'Mini loader (Thaler 2320)', 'Bed tiller', 'Plough', 'Tractor trailer', 'Car trailer'], true),
  },
  {
    kind: 'opplaering', title_no: 'Dokumentert opplæring – mattrygghet', title_en: 'Documented training – food safety',
    fields: [
      yn('hender_for', 'Jeg vasker alltid hendene før arbeid med grønnsaker, salat og bær', 'I always wash my hands before working with vegetables, lettuce and berries'),
      yn('hender_toalett', 'Jeg vasker alltid hendene etter toalettbesøk', 'I always wash my hands after going to the toilet'),
      yn('syk', 'Jeg holder meg hjemme hvis jeg er syk', 'I stay at home if I am sick'),
      yn('pose', 'Jeg bruker alltid pose (kasseforing) i sammenleggbare kasser til alt annet enn jordbær', 'I always use a plastic bag in the folding boxes for everything except strawberries'),
      yn('kjol', 'Jeg setter grønnsaker, salat og bær på kjøl innen 3 timer', 'I put vegetables, lettuce and berries in the cooler within 3 hours'),
      ch('kasser', 'Hva gjør jeg med skitne og ødelagte kasser?', 'What do I do with dirty or broken boxes?', ['Sorterer dem ut (til vask eller bytte)', 'Bruker dem'], ['Sort them out (for washing or replacement)', 'Use them']),
      usr('trener', 'Hvem gir deg opplæring?', 'Who is training you?'),
      dt('dato', 'Dato for opplæring', 'Date of training'),
      sig('sign_elev', 'Din signatur', 'Your signature'),
      sig('sign_trener', 'Signatur fra den som gir opplæring', "Trainer's signature"),
    ],
  },
  {
    kind: 'opplaering', title_no: 'Sesongstart jordbær – før du begynner å plukke', title_en: 'Strawberry season start – before you start picking',
    intro_no: 'Fylles ut før du begynner å jobbe med jordbær i Bærgen AS.',
    intro_en: 'Fill this in before you start working with strawberries at Bærgen AS.',
    fields: [
      yn('regler', 'Har du lest «Regler for arbeid med jordbær»?', 'Have you read "Rules for working with strawberries"?'),
      yn('film_plukk', 'Har du sett filmen om hvordan man plukker jordbær?', 'Have you seen the video about how to pick strawberries?'),
      yn('film_rens', 'Har du sett filmen om hvordan man renser jordbærplanter?', 'Have you seen the video about how to clean strawberry plants?'),
      yn('mapper', 'Har du sett gjennom generell informasjon og produksjonssystemet?', 'Have you looked through general information and the production system?'),
      lt('for_plukk', 'Hva gjør vi alltid før vi begynner å plukke jordbær?', 'What do we always do before we start picking strawberries?', { required: true }),
      usr('trener', 'Hvem har gått gjennom dette med deg?', 'Who went through this with you?'),
      dt('dato', 'Dato', 'Date'),
      sig('sign_elev', 'Din signatur', 'Your signature'),
      sig('sign_trener', 'Signatur fra den som gir opplæring', "Trainer's signature"),
    ],
  },
  {
    kind: 'sjekkliste', title_no: 'Daglig kontroll jordbær', title_en: 'Daily control strawberries', frequency: 'daglig',
    intro_no: 'Tøm bøttene før kl. 10. Gi beskjed til Jørn Erik hvis bøttene er tomme eller noe ikke ser bra ut.',
    intro_en: 'Empty the buckets before 10 am. Tell Jørn Erik if the buckets are empty or anything looks wrong.',
    fields: [
      nu('kjol_temp', 'Temperatur i kjølen (°C)', 'Temperature in the cooler (°C)'),
      nu('liter_snitt', 'Liter i snitt per bøtte', 'Average litres in each bucket', { required: true }),
      nu('vol_t1', 'Volum tunnel 1 (liter)', 'Volume tunnel 1 (litres)'),
      nu('vol_t4', 'Volum tunnel 4 (liter)', 'Volume tunnel 4 (litres)'),
      nu('vol_t5', 'Volum tunnel 5 (liter)', 'Volume tunnel 5 (litres)'),
      nu('vol_t7', 'Volum tunnel 7 (liter)', 'Volume tunnel 7 (litres)'),
      tx('botter_avvik', 'Bøtter med mye mer eller mindre drensvann?', 'Buckets with much more or less drainage water?'),
      tx('hortimax_g2', 'Varighet for gruppe 2 i Hortimax siste døgn', 'Duration for group 2 in Hortimax last day'),
      nu('ec_botter', 'EC (ledetall) i vannet i bøttene', 'EC in the water in the buckets', { min: 1, max: 1.5, sample: 'EC drensvann', hint_no: 'Skal være mellom 1 og 1,5', hint_en: 'Should be between 1 and 1.5' }),
      nu('ec_jord', 'EC (ledetall) i substratet', 'EC in the substrate', { sample: 'EC substrat' }),
      nu('vann_pst', 'Vanninnhold i substratet i snitt (%)', 'Average water content in the substrate (%)'),
      nu('ph_jord', 'pH i substratet', 'pH in the substrate', { sample: 'pH substrat' }),
    ],
  },
  {
    kind: 'sjekkliste', title_no: 'Ukentlig sjekk av jordbær', title_en: 'Weekly strawberry check', frequency: 'ukentlig',
    fields: [
      nu('ec_press', 'EC (ledetall) i pressvann', 'EC in press water', { sample: 'EC pressvann' }),
      nu('ph_press', 'pH i pressvann', 'pH in press water', { sample: 'pH pressvann' }),
      ch('vaer', 'Hvordan har været vært de siste tre dagene?', 'What has the weather been like the last three days?', ['Sol og opphold', 'Regn', 'Litt av alt'], ['Sun and dry', 'Rain', 'A bit of everything']),
      ch('graaskimmel', 'Ser du mye gråskimmel?', 'Do you see much grey mould?', ['Ja, mye på stilker og bær', 'Ja, litt', 'Ser ikke noe'], ['Yes, a lot on stems and berries', 'Yes, a little', 'None'], { flag_options: [0] }),
      ch('utlopere', 'Status på utløpere?', 'Status of runners?', ['For mye utløpere', 'Litt, men ok', 'Ingen'], ['Too many runners', 'A few, but ok', 'None']),
      ph('bilde_t1', 'Bilde av planter i tunnel 1', 'Photo of plants in tunnel 1'),
      ph('bilde_t45', 'Bilde av planter i tunnel 4/5', 'Photo of plants in tunnel 4/5'),
      ph('bilde_t7', 'Bilde av planter i tunnel 7', 'Photo of plants in tunnel 7'),
      lt('merknad', 'Merknad', 'Remarks'),
      lt('laerdom', 'Noe vi har lært denne uken som vi bør huske?', 'Anything we learned this week that we should remember?'),
    ],
  },
  {
    kind: 'sjekkliste', title_no: 'Renhold', title_en: 'Cleaning', frequency: 'ukentlig',
    intro_no: 'Sjekk at det er rent i plukkebua, kjølen, brakka og på toalettet.',
    intro_en: 'Check that the picking shed, the cooler, the barrack and the toilet are clean.',
    fields: [
      yn('toalett', 'Er toalettet rengjort?', 'Is the toilet cleaned?', { flag_on: 'nei' }),
      yn('kjol', 'Er kjølen ren?', 'Is the cooler clean?', { flag_on: 'nei' }),
      yn('plukkebua', 'Er plukkebua ren?', 'Is the picking shed clean?', { flag_on: 'nei' }),
      yn('brakka', 'Er brakka ren?', 'Is the barrack clean?', { flag_on: 'nei' }),
      lt('merknad', 'Merknad', 'Remarks'),
    ],
  },
  {
    kind: 'sjekkliste', title_no: 'Filterbytte', title_en: 'Filter change', frequency: 'ved behov',
    fields: [
      ch('filter', 'Hvilket filter byttet du?', 'Which filter did you change?', ['Lite filter ut fra gjødselblander', 'Stort sandfilter inn til gjødselblander'], ['Small filter out of the fertiliser mixer', 'Large sand filter into the fertiliser mixer']),
      lt('kommentar', 'Kommentar', 'Comment'),
    ],
  },
  {
    kind: 'sjekkliste', title_no: 'Egenkontroll av sprøyteutstyr', title_en: 'Self-inspection of spraying equipment', frequency: 'sesong',
    intro_no: 'Egenkontroll av håndholdt/ryggbåret sprøyteutstyr etter Mattilsynets krav. Husk ren sprøyte før kontroll.',
    intro_en: 'Self-inspection of handheld/backpack sprayers as required by the Norwegian Food Safety Authority. Clean the sprayer first.',
    fields: [
      tx('sproyte', 'Hvilken sprøyte?', 'Which sprayer?', { required: true }),
      yn('tett', 'Er sprøyta tett (ingen lekkasjer)?', 'Is the sprayer tight (no leaks)?', { flag_on: 'nei' }),
      yn('dyser', 'Er dysene hele og gir jevnt sprøytebilde?', 'Are the nozzles intact with an even spray pattern?', { flag_on: 'nei' }),
      yn('manometer', 'Virker trykk/manometer?', 'Does the pressure gauge work?', { flag_on: 'nei' }),
      lt('beskrivelse', 'Beskriv sprøyten og eventuelle feil', 'Describe the sprayer and any faults'),
    ],
  },
  {
    kind: 'avvik', title_no: 'Registrering av avvik', title_en: 'Report a deviation',
    intro_no: 'Bruk skjemaet for avvik som må utbedres, nesten-ulykker, farer og skader.',
    intro_en: 'Use this form for deviations that need fixing, near misses, hazards and injuries.',
    fields: [
      ch('type', 'Hvilken type avvik?', 'What type of deviation?', ['Skade / nesten-ulykke', 'Elektrisk (sikringer, varme, lukt, ødelagte koblinger)', 'Vann (lekkasjer, ødelagte ledninger, pumper)', 'Utstyr som ikke virker', 'Annet'],
        ['Injury / near miss', 'Electrical (fuses, heat, smell, broken connections)', 'Water (leaks, broken pipes, pumps)', 'Equipment not working', 'Other']),
      lt('hva', 'Beskriv hva som skjedde / hva som er farlig', 'Describe what happened / what is dangerous', { required: true }),
      ph('bilde', 'Bilde', 'Photo'),
      lt('tiltak', 'Hva kan gjøres for å redusere faren? Har du utbedret noe selv?', 'What can be done to reduce the risk? Did you fix anything yourself?'),
      yn('beskjed', 'Har du gitt beskjed til Jørn Erik?', 'Have you told Jørn Erik?', { required: false }),
    ],
  },
];

const AREAS = [
  ['Avd 1 Tomathus', 'veksthus', 'toppe', null, 'Tomat'], ['Avd 2 Salathus', 'veksthus', 'toppe', null, 'Salat'],
  ['Avd 3 Rampen', 'veksthus', 'toppe', null, null], ['Avd 4 Storehuset', 'veksthus', 'toppe', null, null],
  ['Avd 5 Rosehuset', 'veksthus', 'toppe', null, null],
  ['Liten tunnel', 'tunnel', 'baergen', null, 'Jordbær'], ['Stort jordbæranlegg', 'tunnel', 'baergen', null, 'Jordbær'],
  ['1 Sommersåkeren', 'ute', 'toppe', 3.2, 'Grønngjødsling'], ['2 Bakkamyr', 'ute', 'toppe', 11.1, 'Grønngjødsling'],
  ['3 Myra N', 'ute', 'toppe', 5.0, 'Kålrot'], ['4 Myra S', 'ute', 'toppe', 2.6, 'Kålrot'],
  ['5 Haugane', 'ute', 'toppe', 3.4, 'Beite'], ['6 Andersdalen', 'ute', 'toppe', 3.3, 'Beite'],
  ['7 Bringebæråker', 'ute', 'toppe', 1.2, 'Bringebær'], ['8 Bakkamyra beite', 'ute', 'toppe', 20.8, 'Beite'],
  ['9 Haugane beite', 'ute', 'toppe', 4.5, 'Beite'], ['10 Hønsebeitet', 'ute', 'toppe', 1.5, 'Beite'],
  ['11 Gammel bringebæråker', 'ute', 'toppe', 1.8, 'Beite'], ['12 Jordbærstykket', 'ute', 'toppe', 1.3, 'Beite'],
  ['13 Jordbærhus', 'ute', 'toppe', 4.4, 'Beite'],
];

// Skifteplan 2024 (NLR): [skifte, tidspunkt, produkt, kg/daa]  (møkk i tonn/daa oppgitt som 5000 kg/daa)
const UTE_PLAN = [
  ['1 Sommersåkeren', '1. gjødsling', 'Møkk (5 tonn/daa)', 5000],
  ['2 Bakkamyr', '1. gjødsling', 'Møkk (5 tonn/daa)', 5000],
  ['3 Myra N', 'Vår', 'Møkk (5 tonn/daa)', 5000], ['3 Myra N', 'Vår', 'Fullgjødsel 12-4-18 mikro', 40], ['3 Myra N', 'Overgjødsling', 'Nitrabor-Kalksalpeter', 40],
  ['4 Myra S', 'Vår', 'Møkk (5 tonn/daa)', 5000], ['4 Myra S', 'Vår', 'Grønn EcoPlant', 50], ['4 Myra S', 'Vår', 'Nitrabor-Kalksalpeter', 40],
  ['5 Haugane', 'Vår', 'Fullgjødsel 25-2-6', 20], ['5 Haugane', 'Overgjødsling', 'Fullgjødsel 25-2-6', 20],
  ['6 Andersdalen', 'Vår', 'Fullgjødsel 25-2-6', 20], ['6 Andersdalen', 'Overgjødsling', 'Fullgjødsel 25-2-6', 20],
  ['7 Bringebæråker', 'Vår', 'Fullgjødsel 12-4-18 mikro', 50], ['7 Bringebæråker', 'Etter høsting', 'Nitrabor-Kalksalpeter', 20],
  ['8 Bakkamyra beite', 'Vår', 'Fullgjødsel 25-2-6', 20], ['8 Bakkamyra beite', 'Overgjødsling', 'Fullgjødsel 25-2-6', 20],
  ['9 Haugane beite', 'Vår', 'Fullgjødsel 25-2-6', 20], ['9 Haugane beite', 'Overgjødsling', 'Fullgjødsel 25-2-6', 20],
  ['10 Hønsebeitet', '1. gjødsling', 'Fullgjødsel 25-2-6', 20], ['10 Hønsebeitet', '2. gjødsling', 'Fullgjødsel 25-2-6', 20],
  ['11 Gammel bringebæråker', 'Vår', 'Fullgjødsel 25-2-6', 20], ['11 Gammel bringebæråker', 'Overgjødsling', 'Fullgjødsel 25-2-6', 20],
  ['12 Jordbærstykket', 'Vår', 'Fullgjødsel 25-2-6', 20], ['12 Jordbærstykket', 'Overgjødsling', 'Fullgjødsel 25-2-6', 20],
];

const AZELIS_2024 = [
  ['Kar A (1000 l)', 'Kalksalpeter 150 kg\nJordbærmikro 10 l'],
  ['Kar B (800 l)', 'Pioner NPK Gul 10-4-25 75 kg\nHaifa GrowClean 25 kg\nMagnesiumsulfat 15 kg\nPioner Jordbærmikro 10 l'],
  ['Kar B (800 l) – etter at vegetativ jordbær er avsluttet', 'Pioner NPK Gul 10-4-25 75 kg\nHaifa GrowClean 12,5 kg\nMagnesiumsulfat 12,5 kg\nPioner Mikro Plus m/jern 6 l\nJernchelat 6 % EDDHA 0,5 kg'],
  ['Kar C (800 l)', 'Pioner NPK Rød 9-5-30 75 kg\nHaifa GrowClean 15 kg\nMagnesiumsulfat Bittersalt FCC 15 kg\nPioner Jordbærmikro 10 l\nJernchelat 6 % EDDHA 0,5 kg'],
  ['Azelis Seaweed (vanning)', '3,5 ml per liter vann. Første vanning etter planting og etter 10–14 dager. Kan gjentas på jordbær etter 1. flor.'],
];
const AZELIS_MIXER = 'Blanderinnstilling (A/B/C liter per 1000 l, EC):\nOppvanning jordbær 50/40/0, EC 1,3\nVegetativ jordbær 40/45/0, EC 1,3\nGenerativ jordbær 40/0/75, EC 1,3\nBlomst/agurk vegetativ 45/85/0, EC 1,8\nAgurk generativ 25/55/10, EC 1,7\nSalat/tomat start 40/50/10, EC 1,7\nTomat blomst–frukt 20/40/10, EC 2,2\nTomat fruktutvikling 20/50/15, EC 2,2';

function seed2(db) {
  if (db.prepare('SELECT COUNT(*) n FROM areas').get().n === 0) {
    const ins = db.prepare('INSERT INTO areas (name, kind, company, daa, crop, sort) VALUES (?,?,?,?,?,?)');
    AREAS.forEach((a, i) => ins.run(a[0], a[1], a[2], a[3], a[4], i + 1));
  }
  if (db.prepare('SELECT COUNT(*) n FROM form_templates').get().n === 0) {
    const ins = db.prepare('INSERT INTO form_templates (kind, title_no, title_en, intro_no, intro_en, fields_json, frequency, valid_months, sort) VALUES (?,?,?,?,?,?,?,?,?)');
    TEMPLATES.forEach((tp, i) => ins.run(tp.kind, tp.title_no, tp.title_en, tp.intro_no || null, tp.intro_en || null, JSON.stringify(tp.fields), tp.frequency || null, tp.valid_months || null, i + 1));
  }
  if (db.prepare('SELECT COUNT(*) n FROM fert_plans').get().n === 0) {
    const plan = db.prepare('INSERT INTO fert_plans (name, kind, valid_from) VALUES (?,?,?)');
    const item = db.prepare('INSERT INTO fert_plan_items (plan_id, label, details, area_id, product, kg_per_daa, sort) VALUES (?,?,?,?,?,?,?)');
    const az = plan.run('Azelis stamløsning (09.08.2024)', 'stamlosning', '2024-08-09').lastInsertRowid;
    AZELIS_2024.forEach(([l, d], i) => item.run(az, l, d, null, null, null, i + 1));
    item.run(az, 'Blanderinnstilling (oppslag)', AZELIS_MIXER, null, null, null, 99);
    const ute = plan.run('Skifteplan 2024 (NLR)', 'ute', '2024-04-04').lastInsertRowid;
    const areaId = (n) => (db.prepare('SELECT id FROM areas WHERE name = ?').get(n) || {}).id || null;
    UTE_PLAN.forEach(([a, when, prod, kg], i) => item.run(ute, `${a} – ${when}`, `${prod}, ${kg >= 1000 ? (kg / 1000) + ' tonn' : kg + ' kg'}/daa`, areaId(a), prod, kg, i + 1));
  }
  if (db.prepare('SELECT COUNT(*) n FROM products').get().n === 0) {
    const ins = db.prepare('INSERT INTO products (name, kind, note) VALUES (?,?,?)');
    ins.run('Thiovit', 'kjemisk', 'Brukt mot mjøldogg på jordbær (2022). Legg inn sperrefrist og datablad.');
    ins.run('Bonzi', 'vekstregulering', 'Retardering. Legg inn sperrefrist og datablad.');
    ins.run('Compact 5', 'vekstregulering', 'Retardering. Legg inn sperrefrist og datablad.');
    ins.run('Rovmidd (Cucumeris)', 'biologisk', 'Nyttedyr mot trips/midd.');
    ins.run('Azelis SilicaPower', 'annet', 'Forebyggende, 50 ml/daa ukentlig (Azelis).');
    ins.run('Azelis SalicylPure', 'annet', 'Forebyggende, 100 ml/daa ukentlig (Azelis).');
  }
}

module.exports = { SCHEMA2, seed2, TEMPLATES };
