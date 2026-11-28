import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getEditorialBlockReason,
  normalizeDisplayTitle,
} from '../scripts/lib/editorial-rules.js';

test('editorial rules block the Nostalgia festival without blocking ordinary nostalgia', () => {
  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'Mii de oameni au dat startul festivalului Nostalgia în Pădurea Băneasa',
      summary:
        'Muzica anilor 90 și 2000 a transformat Pădurea Băneasa într-o petrecere.',
    }),
    'commercial-festival-or-nostalgia'
  );

  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'O expoziție din Iași vorbește despre nostalgia copilăriei din anii 90',
      summary:
        'Artiștii folosesc fotografii de familie și obiecte vechi pentru a spune o poveste despre memorie.',
    }),
    null
  );
});

test('editorial rules block sponsored and advertorial stories', () => {
  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'Spitalul care contactează peste 2.000 de pacienți lunar după externare (P)',
      summary: 'Un material despre servicii medicale private.',
    }),
    'sponsored-or-advertorial'
  );

  assert.equal(
    getEditorialBlockReason({
      originalTitle: 'Advertorial: o companie lansează o clinică nouă',
      summary: 'Articol sponsorizat despre o investiție privată.',
    }),
    'sponsored-or-advertorial'
  );
});

test('editorial rules block routine Republic of Moldova stories but allow exceptional civic wins', () => {
  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'Un nou pod peste Prut și primii kilometri de autostradă din R. Moldova',
      summary:
        'Guvernele anunță un proiect de infrastructură rutieră între România și Republica Moldova.',
    }),
    'routine-republic-of-moldova-story'
  );

  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'Premieră pentru drepturile LGBT în Republica Moldova: cuplurile primesc protecție legală',
      summary:
        'Decizia marchează o victorie civică pentru egalitate și drepturile omului.',
    }),
    null
  );

  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'Peste 165 de obiective rurale participă la Noaptea Muzeelor la Sate',
      summary:
        'Evenimentul are loc în România, iar între participanți sunt și 13 obiective din Republica Moldova.',
    }),
    null
  );
});

test('editorial rules block routine Bacalaureat grade stories', () => {
  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'David Alecu, cu media 10 la Bac, este admis la Universitatea din Groningen',
      summary:
        'Absolventul din Buzău a obținut media maximă la Bacalaureat și va studia Computing Science.',
    }),
    'routine-national-exam-result'
  );

  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'De la 8,85 la media 10 după contestații la Bacalaureat 2026',
      summary: 'Nota la Limba română a crescut după recorectarea lucrării.',
    }),
    'routine-national-exam-result'
  );

  assert.equal(
    getEditorialBlockReason({
      originalTitle: 'Un program gratuit îi pregătește pe elevii din sate pentru Bac',
      summary:
        'Profesorii voluntari organizează cursuri săptămânale de matematică și limba română.',
    }),
    null
  );
});

test('editorial rules block trauma-led recovery stories with varied rescue language', () => {
  const blockedStories = [
    {
      originalTitle:
        'Un băiat care a suferit 10 fracturi după ce a căzut de la etaj poate merge din nou',
      summary: 'Recuperarea copilului este prezentată ca un succes medical.',
    },
    {
      originalTitle:
        'Un pacient cu arsuri grave, transportat în Belgia cu o aeronavă militară',
      summary: 'Misiunea umanitară a transferat pacientul la un spital din Liège.',
    },
    {
      originalTitle:
        'Jandarmul care a salvat un bătrân căzut cu scaunul rulant într-un pârâu',
      summary: 'Jandarmul a fost decorat pentru intervenție.',
    },
  ];

  for (const story of blockedStories) {
    assert.equal(getEditorialBlockReason(story), 'negative-premise-with-happy-ending');
  }
});

test('editorial rules distinguish captured images from captured suspects', () => {
  assert.equal(
    getEditorialBlockReason({
      originalTitle: 'Misiunea Hera a surprins craterul de pe asteroidul Dimorphos',
      summary: 'Instrumentul HyperScout-H contribuie la studierea efectelor impactului DART.',
    }),
    null
  );

  for (const originalTitle of [
    'Un suspect prins după un jaf',
    'Doi suspecți prinși în flagrant',
    'Polițiștii au recuperat bicicletele furate',
  ]) {
    assert.equal(getEditorialBlockReason({ originalTitle, summary: '' }), 'crime-resolution');
  }
});

test('editorial rules block support stories whose core premise is a disaster aftermath', () => {
  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'Primăria prelungește decontarea chiriilor pentru locatarii blocului din Rahova afectat de explozie',
      summary:
        'Familiile afectate primesc încă un an de sprijin financiar pentru chirie.',
    }),
    'negative-premise-with-happy-ending'
  );
});

test('editorial rules block W33 bear rescue from shooting (4a714ccb8beb792e)', () => {
  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'Ursoaică și doi pui salvați de la împușcare. Au fost capturați la Brașov și duși definitiv în rezervația de la Zărnești',
      summary:
        "A mother bear and her two cubs, who were frequently seen near apartment buildings in Brașov, have been safely captured and relocated to the Zărnești bear sanctuary. This humane solution avoids potential conflicts and ensures the animals' well-being. It's a great outcome for both wildlife and the community.",
    }),
    'negative-premise-with-happy-ending'
  );
});

test('editorial rules block W33 product profiles that are still speculative', () => {
  assert.equal(
    getEditorialBlockReason({
      originalTitle:
        'Anima Felix, aplicația românească ce vrea să-ți fie partener de liniște în momentele de anxietate',
      summary:
        'Sebastian Cochinescu a trecut prin mai multe domenii ale tehnologiei și de data aceasta încearcă să dezvolte un produs dedicat.',
    }),
    'speculative-commercial-product'
  );

  assert.equal(
    getEditorialBlockReason({
      originalTitle: 'Compania a lansat o aplicație gratuită pentru donatorii de sânge',
      summary: 'Aplicația este disponibilă și conectează deja donatorii cu centrele locale.',
    }),
    null
  );
});

test('editorial rules block school olympiad results but allow the Olympic Games', () => {
  const schoolOlympiadStories = [
    {
      originalTitle:
        'Elevii români au câștigat șase medalii la Olimpiada Internațională de Matematică',
      summary: 'Lotul României a concurat cu elevi din peste 120 de țări.',
    },
    {
      originalTitle:
        'România a obținut aur la Olimpiada Central-Europeană de Inteligență Artificială',
      summary: 'Liceenii români au urcat pe podiumul competiției.',
    },
  ];

  for (const story of schoolOlympiadStories) {
    assert.equal(getEditorialBlockReason(story), 'school-academic-olympiad');
  }

  assert.equal(
    getEditorialBlockReason({
      originalTitle: 'România a câștigat aur la Jocurile Olimpice de la Los Angeles',
      summary: 'Sportiva română a încheiat finala pe primul loc.',
    }),
    null
  );
});

test('normalizeDisplayTitle strips HTML, entities, and source labels', () => {
  assert.equal(
    normalizeDisplayTitle(
      '<span class="title-highlight">Oana Opriș &amp; Genuin</span> | ”Familia stă mereu înaintea banilor”'
    ),
    'Oana Opriș & Genuin | ”Familia stă mereu înaintea banilor”'
  );

  assert.equal(
    normalizeDisplayTitle(
      'GRAFIC. Explozia fotovoltaicului pune soarele în fruntea surselor de generare'
    ),
    'Explozia fotovoltaicului pune soarele în fruntea surselor de generare'
  );

  assert.equal(
    normalizeDisplayTitle(
      'Mega terminal la Aeroportul „Henri Coandă”. Proiect de 176.000 mp pentru 30 de milioane de pasageri anual. FOTO&VIDEO'
    ),
    'Mega terminal la Aeroportul „Henri Coandă”. Proiect de 176.000 mp pentru 30 de milioane de pasageri anual'
  );

  assert.equal(
    normalizeDisplayTitle(
      'Plecat din România la 4 ani, Vladimir și-a lansat firma când avea 17 ani – VIDEO interviu StartupCafe'
    ),
    'Plecat din România la 4 ani, Vladimir și-a lansat firma când avea 17 ani'
  );

  assert.equal(
    normalizeDisplayTitle(
      'Cerere în căsătorie pe Empire State Building. Doi tineri au escaladat turnul și au desfășurat un banner | VIDEO & FOTO'
    ),
    'Cerere în căsătorie pe Empire State Building. Doi tineri au escaladat turnul și au desfășurat un banner'
  );

  assert.equal(
    normalizeDisplayTitle(
      'Rochia cu care Bella Hadid a făcut furori în Franța | GALERIE FOTO'
    ),
    'Rochia cu care Bella Hadid a făcut furori în Franța'
  );

  assert.equal(
    normalizeDisplayTitle('Lista cu propunerile de miniștri rămâne neschimbată.'),
    'Lista cu propunerile de miniștri rămâne neschimbată.'
  );
});
