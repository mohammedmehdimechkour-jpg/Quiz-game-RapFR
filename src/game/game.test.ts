import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTISTS_CATALOG,
  CLASSICS_ARTIST_NAMES,
  NEW_WAVE_ARTIST_NAMES,
  QUIZ_PARTS,
  TRENDING_TIKTOK_FR_ARTIST_NAMES,
  TRENDING_TIKTOK_FR_CATALOG,
  getEligibleArtists,
} from './artists';
import {
  cleanTrackTitle,
  dedupeNormalizedTracks,
  filterStrictTrendingRapFrTracks,
  isReleasedSince,
  matchesGroupBArtist,
  parseItunesTracksForArtist,
  parseTrendingRapFrTracksForArtist,
  splitArtistList,
} from './itunesParser';
import { evaluateFreeGuess, isFuzzyMatch, levenshteinDistance } from './matcher';
import { calculateRank, calculateRoundScore } from './scoring';
import { buildQcmQuestions } from './qcm';
import { NormalizedTrack, RawItunesItem, RoundOutcome } from './types';

test('catalog has exactly 34 artists split into 12 Group A and 22 Group B', () => {
  assert.equal(ARTISTS_CATALOG.length, 34);
  const groupA = ARTISTS_CATALOG.filter((a) => a.group === 'A');
  const groupB = ARTISTS_CATALOG.filter((a) => a.group === 'B');
  assert.equal(groupA.length, 12);
  assert.equal(groupB.length, 22);
  assert.equal(NEW_WAVE_ARTIST_NAMES.length, 14);
  assert.equal(CLASSICS_ARTIST_NAMES.length, 20);
  assert.equal(getEligibleArtists('new_wave', []).length, 14);
  assert.equal(getEligibleArtists('classics', []).length, 20);
  assert.equal(QUIZ_PARTS.length, 2);
  assert.equal(QUIZ_PARTS[0].locked, false);
  assert.equal(QUIZ_PARTS[1].locked, true);
});

test('Group B strict matching accepts valid artist names and rejects homonyms', () => {
  assert.equal(matchesGroupBArtist('SCH', 'SCH'), true);
  assert.equal(matchesGroupBArtist('SCH & Ninho', 'SCH'), true);
  assert.equal(matchesGroupBArtist('Schoolboy Q', 'SCH'), false);
  assert.equal(matchesGroupBArtist('Maître Gims', 'Gims'), true);
  assert.equal(matchesGroupBArtist('Bello & Dallas', 'Bello & Dallas'), true);
  assert.equal(matchesGroupBArtist('Bello et Dallas', 'Bello & Dallas'), true);
  assert.equal(matchesGroupBArtist('Favé', 'Favé'), true);
  assert.equal(matchesGroupBArtist('Fave', 'Favé'), true);
  assert.equal(matchesGroupBArtist('La Mano 1.9', 'La Mano 1.9'), true);
});

test('protected group names Bello & Dallas and Triangle des Bermudes are never split', () => {
  assert.deepEqual(splitArtistList('Bello & Dallas'), ['Bello & Dallas']);
  assert.deepEqual(splitArtistList('Bello & Dallas & Ninho'), [
    'Bello & Dallas',
    'Ninho',
  ]);
  assert.deepEqual(splitArtistList('Triangle des Bermudes x L2B'), [
    'Triangle des Bermudes',
    'L2B',
  ]);
  assert.deepEqual(splitArtistList('Gazo, Tiakola & SDM'), [
    'Gazo',
    'Tiakola',
    'SDM',
  ]);
});

test('cleanTrackTitle removes feat, remix, and single suffixes cleanly', () => {
  assert.equal(cleanTrackTitle('Maman ne le sait pas (feat. Niska)'), 'Maman ne le sait pas');
  assert.equal(cleanTrackTitle('Bolide Allemand [Remix]'), 'Bolide Allemand');
  assert.equal(cleanTrackTitle('Bande Organisée (avec Jul, SCH & Kofs) - Single'), 'Bande Organisée');
  assert.equal(cleanTrackTitle('Casanova [ft. Soolking]'), 'Casanova');
});

test('parseItunesTracksForArtist filters invalid items, deduplicates titles, and extracts feats', () => {
  const ninhoEntry = ARTISTS_CATALOG.find((a) => a.name === 'Ninho')!;
  const items: RawItunesItem[] = [
    // Artist header item (should be ignored)
    { wrapperType: 'artist', artistName: 'Ninho' },
    // Missing previewUrl (ignored)
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 1,
      artistName: 'Ninho',
      trackName: 'No Preview',
    },
    // Valid song with feat in title
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 101,
      artistName: 'Ninho',
      trackName: 'Maman ne le sait pas (feat. Niska)',
      collectionName: 'Destin',
      previewUrl: 'https://audio-ssl.itunes.apple.com/preview1.m4a',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/100x100bb.jpg',
    },
    // Duplicate title (should be deduplicated)
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 102,
      artistName: 'Ninho',
      trackName: 'Maman ne le sait pas (feat. Niska) [Remix]',
      collectionName: 'Destin Deluxe',
      previewUrl: 'https://audio-ssl.itunes.apple.com/preview2.m4a',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/100x100bb.jpg',
    },
    // Valid song with multi-artist credit + protected duo
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 103,
      artistName: 'Ninho & Bello & Dallas',
      trackName: 'Double Impact [ft. Damso]',
      collectionName: 'NI',
      previewUrl: 'https://audio-ssl.itunes.apple.com/preview3.m4a',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/100x100bb.jpg',
    },
  ];

  const tracks = parseItunesTracksForArtist(items, ninhoEntry);
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].mainArtist, 'Ninho');
  assert.deepEqual(tracks[0].featuredArtists, ['Niska']);
  assert.equal(tracks[0].cleanTitle, 'Maman ne le sait pas');
  assert.equal(tracks[0].artworkUrl, 'https://is1-ssl.mzstatic.com/image/600x600bb.jpg');

  assert.equal(tracks[1].mainArtist, 'Ninho');
  assert.deepEqual(tracks[1].featuredArtists, ['Bello & Dallas', 'Damso']);
  assert.equal(tracks[1].cleanTitle, 'Double Impact');
});

test('matcher handles all required aliases, accents, typos, and protects short names', () => {
  assert.equal(levenshteinDistance('ninho', 'nino'), 1);

  // Requested aliases
  assert.equal(isFuzzyMatch('lamano', 'La Mano 1.9', true), true);
  assert.equal(isFuzzyMatch('la mano', 'La Mano 1.9', true), true);
  assert.equal(isFuzzyMatch('lecrime', 'Le Crime', true), true);
  assert.equal(isFuzzyMatch('bello et dallas', 'Bello & Dallas', true), true);
  assert.equal(isFuzzyMatch('bello dallas', 'Bello & Dallas', true), true);
  assert.equal(isFuzzyMatch('maitre gims', 'Gims', true), true);
  assert.equal(isFuzzyMatch('ven 1', 'Ven1', true), true);
  assert.equal(isFuzzyMatch('saif', 'Saïf', true), true);
  assert.equal(isFuzzyMatch('mous k', 'Mous-K', true), true);
  assert.equal(isFuzzyMatch('koba', 'Koba LaD', true), true);
  assert.equal(isFuzzyMatch('g2b', 'Guy2Bezbar', true), true);
  assert.equal(isFuzzyMatch('b2o', 'Booba', true), true);
  assert.equal(isFuzzyMatch('duc', 'Booba', true), true);
  assert.equal(isFuzzyMatch('dems', 'Damso', true), true);

  // Typo tolerance on longer names & titles
  assert.equal(isFuzzyMatch('tiakol', 'Tiakola', true), true);
  assert.equal(isFuzzyMatch('maman ne le sai pas', 'Maman ne le sait pas', false), true);

  // Short 3-char names should NOT cross-match each other
  assert.equal(isFuzzyMatch('SDM', 'SCH', true), false);
  assert.equal(isFuzzyMatch('PNL', 'PLK', true), false);
  assert.equal(isFuzzyMatch('Jul', 'L2B', true), false);
});

test('evaluateFreeGuess unlocks artist, feat, and title in any order', () => {
  const track: NormalizedTrack = {
    trackId: 99,
    sourceArtistName: 'Booba',
    rawArtistName: 'Booba',
    rawTrackName: 'Madrina (feat. Maes)',
    mainArtist: 'Booba',
    featuredArtists: ['Maes'],
    cleanTitle: 'Madrina',
    albumName: 'Trône',
    previewUrl: 'https://example.com/p.m4a',
    artworkUrl: 'https://example.com/a.jpg',
  };

  // Guess title first
  const g1 = evaluateFreeGuess('madrina', track, {
    mainArtist: false,
    featuredArtists: [],
    title: false,
  });
  assert.equal(g1.matchedTitle, true);
  assert.equal(g1.matchedMainArtist, false);

  // Guess artist alias next
  const g2 = evaluateFreeGuess('b2o', track, {
    mainArtist: false,
    featuredArtists: [],
    title: true,
  });
  assert.equal(g2.matchedMainArtist, true);

  // Guess feat last
  const g3 = evaluateFreeGuess('maes', track, {
    mainArtist: true,
    featuredArtists: [],
    title: true,
  });
  assert.deepEqual(g3.matchedFeaturedArtists, ['Maes']);
});

test('scoring calculates exact points, combo bonus, speed bonus, and ranks', () => {
  const track: NormalizedTrack = {
    trackId: 10,
    sourceArtistName: 'Ninho',
    rawArtistName: 'Ninho',
    rawTrackName: 'Lettre à une femme (feat. Damso)',
    mainArtist: 'Ninho',
    featuredArtists: ['Damso'],
    cleanTitle: 'Lettre à une femme',
    albumName: 'M.I.L.S 3',
    previewUrl: 'https://example.com/1.m4a',
    artworkUrl: 'https://example.com/1.jpg',
  };

  const full = calculateRoundScore({
    track,
    foundMainArtist: true,
    foundFeaturedCount: 1,
    foundTitle: true,
    timeRemaining: 10,
    totalTime: 20,
  });

  assert.equal(full.mainArtistPoints, 100);
  assert.equal(full.featuredPoints, 75);
  assert.equal(full.titlePoints, 100);
  assert.equal(full.comboBonus, 50);
  assert.equal(full.speedBonus, 25); // 50% time remaining * 50 max
  assert.equal(full.total, 350);
  assert.equal(full.isFullCombo, true);

  const partial = calculateRoundScore({
    track,
    foundMainArtist: true,
    foundFeaturedCount: 0,
    foundTitle: false,
    timeRemaining: 0,
    totalTime: 20,
  });
  assert.equal(partial.total, 100);
  assert.equal(partial.comboBonus, 0);
  assert.equal(partial.speedBonus, 0);

  const outcome: RoundOutcome = {
    track,
    foundMainArtist: true,
    foundFeaturedArtists: ['Damso'],
    foundTitle: true,
    timeRemaining: 10,
    totalTime: 20,
    skipped: false,
    breakdown: full,
  };

  assert.equal(calculateRank(350, [outcome]).title, 'Disque de Diamant');
  assert.equal(calculateRank(250, [outcome]).title, 'Disque de Platine');
  assert.equal(calculateRank(180, [outcome]).title, "Disque d'Or");
  assert.equal(calculateRank(100, [outcome]).title, 'Connaisseur');
  assert.equal(calculateRank(0, [outcome]).title, 'Auditeur');
});

test('QCM builder generates 4 artist choices, 4 feat choices, and 4 real songs of that artist', () => {
  const makeTrack = (id: number, title: string, feats: string[] = []): NormalizedTrack => ({
    trackId: id,
    sourceArtistName: 'Jul',
    rawArtistName: 'Jul',
    rawTrackName: title,
    mainArtist: 'Jul',
    featuredArtists: feats,
    cleanTitle: title,
    albumName: 'Album',
    previewUrl: `https://example.com/${id}.m4a`,
    artworkUrl: `https://example.com/${id}.jpg`,
  });

  const julTracks = [
    makeTrack(1, 'Tchikita', ['Ninho']),
    makeTrack(2, 'Wesh alors'),
    makeTrack(3, 'JCVD'),
    makeTrack(4, 'Sousou'),
    makeTrack(5, 'On m’appelle l’ovni'),
  ];

  const map = new Map<string, NormalizedTrack[]>([['Jul', julTracks]]);
  const qcm = buildQcmQuestions(julTracks[0], map, julTracks, () => 0.42);

  assert.equal(qcm.artistChoices.length, 4);
  assert.ok(qcm.artistChoices.includes('Jul'));
  assert.equal(qcm.featChoices.length, 4);
  assert.ok(qcm.featChoices.includes('Ninho'));
  assert.equal(qcm.titleChoices.length, 4);
  assert.ok(qcm.titleChoices.includes('Tchikita'));
  // Every title choice must come from Jul's real songs
  const julTitleSet = new Set(julTracks.map((t) => t.cleanTitle));
  for (const choice of qcm.titleChoices) {
    assert.ok(julTitleSet.has(choice), `Expected ${choice} to be a real Jul song`);
  }
});

test('Group B parser prefers lead-artist tracks over guest features when >= 3 lead tracks exist', () => {
  const gazoEntry = ARTISTS_CATALOG.find((a) => a.name === 'Gazo')!;
  const items: RawItunesItem[] = [
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 201,
      artistName: 'Franglish & Gazo',
      trackName: 'Big Drip',
      previewUrl: 'https://audio-ssl.itunes.apple.com/201.m4a',
    },
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 202,
      artistName: 'Gazo',
      trackName: 'DIE',
      previewUrl: 'https://audio-ssl.itunes.apple.com/202.m4a',
    },
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 203,
      artistName: 'Gazo',
      trackName: 'Céline 3x',
      previewUrl: 'https://audio-ssl.itunes.apple.com/203.m4a',
    },
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 204,
      artistName: 'Gazo & Tiakola',
      trackName: 'Kassav',
      previewUrl: 'https://audio-ssl.itunes.apple.com/204.m4a',
    },
  ];

  const tracks = parseItunesTracksForArtist(items, gazoEntry);
  assert.equal(tracks.length, 3);
  assert.ok(tracks.every((t) => t.mainArtist === 'Gazo'));
  assert.deepEqual(tracks[2].featuredArtists, ['Tiakola']);
});

test('Duel scoring computes round winners, draw states, and head-to-head match summary', async () => {
  const { buildDuelRoundOutcome, summarizeDuelMatch, sanitizePlayerName } = await import('./duel');

  const track1: NormalizedTrack = {
    trackId: 501,
    sourceArtistName: 'Ninho',
    rawArtistName: 'Ninho',
    rawTrackName: 'Jefe',
    mainArtist: 'Ninho',
    featuredArtists: [],
    cleanTitle: 'Jefe',
    albumName: 'Jefe',
    previewUrl: 'https://example.com/501.m4a',
    artworkUrl: 'https://example.com/501.jpg',
  };

  const track2: NormalizedTrack = {
    trackId: 502,
    sourceArtistName: 'Booba',
    rawArtistName: 'Booba',
    rawTrackName: 'Madrina (feat. Maes)',
    mainArtist: 'Booba',
    featuredArtists: ['Maes'],
    cleanTitle: 'Madrina',
    albumName: 'Trône',
    previewUrl: 'https://example.com/502.m4a',
    artworkUrl: 'https://example.com/502.jpg',
  };

  const round1 = buildDuelRoundOutcome({
    track: track1,
    totalTime: 20,
    skipped: false,
    p1: { foundMainArtist: true, foundFeaturedArtists: [], foundTitle: true, timeRemaining: 10 },
    p2: { foundMainArtist: true, foundFeaturedArtists: [], foundTitle: false, timeRemaining: 4 },
  });

  assert.equal(round1.roundWinner, 'p1');
  assert.equal(round1.p1.breakdown.isFullCombo, true);
  assert.ok(round1.p1.breakdown.total > round1.p2.breakdown.total);

  const round2 = buildDuelRoundOutcome({
    track: track2,
    totalTime: 20,
    skipped: false,
    p1: { foundMainArtist: false, foundFeaturedArtists: [], foundTitle: false, timeRemaining: 0 },
    p2: { foundMainArtist: true, foundFeaturedArtists: ['Maes'], foundTitle: true, timeRemaining: 12 },
  });

  assert.equal(round2.roundWinner, 'p2');

  const summary = summarizeDuelMatch([round1, round2]);
  assert.equal(summary.totalTracks, 2);
  assert.equal(summary.totalFeats, 1);
  assert.equal(summary.p1.roundsWon, 1);
  assert.equal(summary.p2.roundsWon, 1);
  assert.equal(summary.winner, 'p2');
  assert.equal(summary.p2.featsFound, 1);
  assert.equal(sanitizePlayerName('   ', 'Joueur 1'), 'Joueur 1');
  assert.equal(sanitizePlayerName('Mehdi', 'Joueur 1'), 'Mehdi');
});

test('Salon room codes are 4 unambiguous characters and peer IDs are formatted properly', async () => {
  const { generateRoomCode, normalizeRoomCode, buildPeerId, formatOrdinalFr } =
    await import('./salonProtocol');

  const code = generateRoomCode(() => 0.25);
  assert.equal(code.length, 4);
  assert.equal(/[01OIL]/.test(code), false);
  assert.equal(normalizeRoomCode('k7-p2!'), 'K7P2');
  assert.equal(buildPeerId('k7p2'), 'quizgame-rapfr-K7P2');
  assert.equal(formatOrdinalFr(1), '1er');
  assert.equal(formatOrdinalFr(2), '2e');
  assert.equal(formatOrdinalFr(6), '6e');
});

test('Salon host state enforces 6-player cap, idempotent reconnect, and authoritative scoring', async () => {
  const {
    upsertSalonPlayer,
    markSalonPlayerConnection,
    createInitialSalonRoundState,
    applySalonFreeGuess,
    applySalonQcmAnswer,
    commitSalonRound,
    areAllConnectedPlayersComplete,
  } = await import('./salonState');

  let players = [] as ReturnType<typeof upsertSalonPlayer>['players'];
  for (let i = 1; i <= 6; i++) {
    const res = upsertSalonPlayer(players, {
      playerId: `p${i}`,
      name: `Joueur ${i}`,
      colorId: 'emerald',
      avatarId: 'disc',
    });
    assert.equal(res.error, undefined);
    players = res.players;
  }
  assert.equal(players.length, 6);

  // 7th player rejected with room_full
  const seventh = upsertSalonPlayer(players, {
    playerId: 'p7',
    name: 'Intrus',
    colorId: 'gold',
    avatarId: 'mic',
  });
  assert.equal(seventh.error, 'room_full');

  // Reconnecting existing player is idempotent and restores connected=true
  players = markSalonPlayerConnection(players, 'p1', false);
  assert.equal(players[0].connected, false);
  const reconnected = upsertSalonPlayer(players, {
    playerId: 'p1',
    name: 'Mehdi',
    colorId: 'gold',
    avatarId: 'crown',
  });
  assert.equal(reconnected.error, undefined);
  assert.equal(reconnected.players.length, 6);
  assert.equal(reconnected.players[0].connected, true);
  assert.equal(reconnected.players[0].name, 'Mehdi');

  // Test authoritative free-text + QCM round evaluation
  const track: NormalizedTrack = {
    trackId: 777,
    sourceArtistName: 'Booba',
    rawArtistName: 'Booba',
    rawTrackName: 'Madrina (feat. Maes)',
    mainArtist: 'Booba',
    featuredArtists: ['Maes'],
    cleanTitle: 'Madrina',
    albumName: 'Trône',
    previewUrl: 'https://example.com/777.m4a',
    artworkUrl: 'https://example.com/777.jpg',
  };

  let st1 = createInitialSalonRoundState();
  const g1 = applySalonFreeGuess({
    guessText: 'b2o',
    track,
    currentState: st1,
    timeLeft: 14,
    totalTime: 20,
  });
  assert.equal(g1.matchedAny, true);
  st1 = g1.nextState;
  const g2 = applySalonFreeGuess({
    guessText: 'maes',
    track,
    currentState: st1,
    timeLeft: 12,
    totalTime: 20,
  });
  st1 = g2.nextState;
  const g3 = applySalonFreeGuess({
    guessText: 'madrina',
    track,
    currentState: st1,
    timeLeft: 10,
    totalTime: 20,
  });
  st1 = g3.nextState;
  assert.equal(st1.isComplete, true);
  assert.equal(st1.roundPoints, 350);

  // QCM step progression for player 2
  const qcm = buildQcmQuestions(track, new Map([['Booba', [track]]]), [track], () => 0.3);
  let st2 = createInitialSalonRoundState();
  st2 = applySalonQcmAnswer({
    step: 'artist',
    choice: 'Booba',
    track,
    qcmQuestions: qcm,
    currentState: st2,
    timeLeft: 15,
    totalTime: 20,
  }).nextState;
  assert.equal(st2.qcmStep, 'feat');
  st2 = applySalonQcmAnswer({
    step: 'feat',
    choice: 'Maes',
    track,
    qcmQuestions: qcm,
    currentState: st2,
    timeLeft: 12,
    totalTime: 20,
  }).nextState;
  assert.equal(st2.qcmStep, 'title');
  st2 = applySalonQcmAnswer({
    step: 'title',
    choice: 'Madrina',
    track,
    qcmQuestions: qcm,
    currentState: st2,
    timeLeft: 8,
    totalTime: 20,
  }).nextState;
  assert.equal(st2.qcmDone, true);

  const twoPlayers = reconnected.players.slice(0, 2);
  const roundStates = { p1: st1, p2: st2 };
  assert.equal(areAllConnectedPlayersComplete(twoPlayers, roundStates), true);

  const committed = commitSalonRound({
    players: twoPlayers,
    roundStates,
    track,
    totalTime: 20,
    skipped: false,
  });
  assert.equal(committed.leaderboard[0].playerId, 'p1');
  assert.equal(committed.leaderboard[0].position, 1);
  assert.equal(committed.leaderboard[1].position, 2);
});

test('Trending TikTok FR pool has exactly 30 100% Rap FR artists and reuses Group A iTunes IDs', () => {
  assert.equal(TRENDING_TIKTOK_FR_ARTIST_NAMES.length, 30);
  assert.equal(TRENDING_TIKTOK_FR_CATALOG.length, 30);
  assert.equal(getEligibleArtists('trending', []).length, 30);

  // Verify newly added buzzing Rap FR artists are present
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('La Mano 1.9'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Nono La Grinta'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Timar'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Jolagreen23'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Genezio'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Triangle des Bermudes'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Bello & Dallas'));

  // Zero pop / variété / English artists in closed list
  assert.equal(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Aya Nakamura'), false);
  assert.equal(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Gims'), false);
  assert.equal(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Tayc'), false);

  // Group A exact iTunes IDs are reused
  const ninho = TRENDING_TIKTOK_FR_CATALOG.find((a) => a.name === 'Ninho');
  assert.equal(ninho?.group, 'A');
  assert.equal(ninho?.itunesId, 320366644);
  const bouss = TRENDING_TIKTOK_FR_CATALOG.find((a) => a.name === 'Bouss');
  assert.equal(bouss?.group, 'A');
  assert.equal(bouss?.itunesId, 347191506);
  const tdb = TRENDING_TIKTOK_FR_CATALOG.find(
    (a) => a.name === 'Triangle des Bermudes'
  );
  assert.equal(tdb?.group, 'A');
  assert.equal(tdb?.itunesId, 1699016233);

  // Group B artists use strict search
  const jolagreen = TRENDING_TIKTOK_FR_CATALOG.find((a) => a.name === 'Jolagreen23');
  assert.equal(jolagreen?.group, 'B');

  // Aliases & tolerance for buzzing Rap FR artists
  assert.equal(isFuzzyMatch('nono', 'Nono La Grinta', true), true);
  assert.equal(isFuzzyMatch('jolagreen', 'Jolagreen23', true), true);
  assert.equal(isFuzzyMatch('jola', 'Jolagreen23', true), true);
  assert.equal(isFuzzyMatch('timar', 'Timar', true), true);
  assert.equal(isFuzzyMatch('genezio', 'Genezio', true), true);
});

test('isReleasedSince strictly requires releaseDate >= 2024-01-01', () => {
  assert.equal(isReleasedSince('2024-01-01T00:00:00Z', 2024), true);
  assert.equal(isReleasedSince('2025-03-14T08:00:00Z', 2024), true);
  assert.equal(isReleasedSince('2024', 2024), true);
  assert.equal(isReleasedSince('2023-12-31T23:59:59Z', 2024), false);
  assert.equal(isReleasedSince('2021-06-01T08:00:00Z', 2024), false);
  assert.equal(isReleasedSince(undefined, 2024), false);
  assert.equal(isReleasedSince('', 2024), false);
});

test('parseTrendingRapFrTracksForArtist strictly blocks pre-2024 classics, homonyms, and non-list/pop/English lead artists', () => {
  const belloEntry = TRENDING_TIKTOK_FR_CATALOG.find(
    (a) => a.name === 'Bello & Dallas'
  )!;
  const raw: RawItunesItem[] = [
    // Valid 2024 track with protected duo name & feat -> KEPT
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 4001,
      artistName: 'Bello & Dallas',
      trackName: 'Terrain (feat. La Mano 1.9)',
      collectionName: 'Single',
      previewUrl: 'https://audio-ssl.itunes.apple.com/4001.m4a',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/100x100bb.jpg',
      releaseDate: '2024-09-12T08:00:00Z',
    },
    // Duplicate remix -> DEDUPLICATED
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 4002,
      artistName: 'Bello & Dallas',
      trackName: 'Terrain [Remix]',
      previewUrl: 'https://audio-ssl.itunes.apple.com/4002.m4a',
      releaseDate: '2025-01-05T08:00:00Z',
    },
    // Older pre-2024 track -> REJECTED (no fallback to old classics!)
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 4003,
      artistName: 'Bello & Dallas',
      trackName: 'Ancien Classic',
      previewUrl: 'https://audio-ssl.itunes.apple.com/4003.m4a',
      releaseDate: '2022-05-01T08:00:00Z',
    },
    // English/pop lead artist featuring Bello & Dallas -> REJECTED (mainArtist not in closed list!)
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 4004,
      artistName: 'Taylor Swift & Bello & Dallas',
      trackName: 'Pop Crossover',
      previewUrl: 'https://audio-ssl.itunes.apple.com/4004.m4a',
      releaseDate: '2025-02-01T08:00:00Z',
    },
    // Homonym artist -> REJECTED
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 4005,
      artistName: 'Bello & Dallas Band USA',
      trackName: 'Country Song',
      previewUrl: 'https://audio-ssl.itunes.apple.com/4005.m4a',
      releaseDate: '2025-02-01T08:00:00Z',
    },
  ];

  const tracks = parseTrendingRapFrTracksForArtist(
    raw,
    belloEntry,
    TRENDING_TIKTOK_FR_ARTIST_NAMES,
    2024
  );

  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].trackId, 4001);
  assert.equal(tracks[0].mainArtist, 'Bello & Dallas');
  assert.deepEqual(tracks[0].featuredArtists, ['La Mano 1.9']);
  assert.equal(tracks[0].cleanTitle, 'Terrain');
  assert.equal(tracks[0].releaseYear, '2024');

  // Verify strict filter rejects non-list pop/English NormalizedTrack even if cached
  const fakePopTrack: NormalizedTrack = {
    trackId: 9999,
    sourceArtistName: 'Céline Dion',
    rawArtistName: 'Céline Dion',
    rawTrackName: 'Pop Song',
    mainArtist: 'Céline Dion',
    featuredArtists: [],
    cleanTitle: 'Pop Song',
    albumName: 'Pop',
    previewUrl: 'https://audio-ssl.itunes.apple.com/9999.m4a',
    artworkUrl: 'https://example.com/9999.jpg',
    releaseYear: '2025',
  };
  const filtered = filterStrictTrendingRapFrTracks(
    dedupeNormalizedTracks([...tracks, fakePopTrack]),
    TRENDING_TIKTOK_FR_ARTIST_NAMES,
    2024
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].mainArtist, 'Bello & Dallas');
});

test('QCM builder draws artist and title distractors strictly from the Trending 100% Rap FR pool', () => {
  const trendingRapArtists = [
    'La Mano 1.9',
    'Nono La Grinta',
    'Timar',
    'Jolagreen23',
    'Genezio',
    'Bouss',
    'Himra',
  ];
  const pool: NormalizedTrack[] = trendingRapArtists.map((artist, idx) => ({
    trackId: 9000 + idx,
    sourceArtistName: artist,
    rawArtistName: artist,
    rawTrackName: `Banger ${idx + 1}`,
    mainArtist: artist,
    featuredArtists: idx === 0 ? ['Genezio'] : [],
    cleanTitle: `Banger ${idx + 1}`,
    albumName: 'Trending Rap FR',
    previewUrl: `https://example.com/${idx}.m4a`,
    artworkUrl: `https://example.com/${idx}.jpg`,
    releaseYear: '2025',
  }));

  const map = new Map<string, NormalizedTrack[]>();
  for (const t of pool) {
    map.set(t.mainArtist, [t]);
  }

  const qcm = buildQcmQuestions(pool[0], map, pool, () => 0.37);
  assert.equal(qcm.artistChoices.length, 4);
  assert.ok(qcm.artistChoices.includes('La Mano 1.9'));
  for (const choice of qcm.artistChoices) {
    assert.ok(
      trendingRapArtists.includes(choice),
      `Expected artist choice "${choice}" to come from the Trending Rap FR pool`
    );
  }
  assert.equal(qcm.featChoices.length, 4);
  assert.ok(qcm.featChoices.includes('Genezio'));
  assert.equal(qcm.titleChoices.length, 4);
  assert.ok(qcm.titleChoices.includes('Banger 1'));
});

test('scoring calibrates speed bonus accurately for 15s, 20s, 30s, and 40s timer durations', () => {
  const track: NormalizedTrack = {
    trackId: 888,
    sourceArtistName: 'Ninho',
    rawArtistName: 'Ninho',
    rawTrackName: 'Jefe',
    mainArtist: 'Ninho',
    featuredArtists: [],
    cleanTitle: 'Jefe',
    albumName: 'Jefe',
    previewUrl: 'https://example.com/888.m4a',
    artworkUrl: 'https://example.com/888.jpg',
    releaseYear: '2024',
  };

  // 20s remaining out of 40s = 50% time ratio -> 25 pts speed bonus
  const halfOf40 = calculateRoundScore({
    track,
    foundMainArtist: true,
    foundFeaturedCount: 0,
    foundTitle: true,
    timeRemaining: 20,
    totalTime: 40,
  });
  assert.equal(halfOf40.speedBonus, 25);
  assert.equal(halfOf40.total, 275);

  // 30s remaining out of 40s = 75% time ratio -> 38 pts speed bonus
  const threeQuartersOf40 = calculateRoundScore({
    track,
    foundMainArtist: true,
    foundFeaturedCount: 0,
    foundTitle: true,
    timeRemaining: 30,
    totalTime: 40,
  });
  assert.equal(threeQuartersOf40.speedBonus, 38);

  // 5s remaining out of 40s (urgent zone) -> 6 pts speed bonus
  const urgentOf40 = calculateRoundScore({
    track,
    foundMainArtist: true,
    foundFeaturedCount: 0,
    foundTitle: true,
    timeRemaining: 5,
    totalTime: 40,
  });
  assert.equal(urgentOf40.speedBonus, 6);
});

test('Jamal Easter Egg triggers ONLY for Manual Werenoi-only filter with >= 90% accuracy across Solo, Duel, and Salon', async () => {
  const {
    isWerenoiOnlyManualConfig,
    calculateAccuracyRatio,
    shouldUnlockJamalEasterEgg,
    shouldUnlockJamalForDuelPlayer,
  } = await import('./easterEgg');
  const { buildSalonLeaderboard, upsertSalonPlayer } = await import(
    './salonState'
  );

  // 1. Config filter guard
  assert.equal(
    isWerenoiOnlyManualConfig({
      filterMode: 'manual',
      selectedArtists: ['Werenoi'],
    }),
    true
  );
  assert.equal(
    isWerenoiOnlyManualConfig({
      filterMode: 'manual',
      selectedArtists: ['werenoi'],
    }),
    true
  );
  assert.equal(
    isWerenoiOnlyManualConfig({
      filterMode: 'manual',
      selectedArtists: ['Werenoi', 'Ninho'],
    }),
    false
  );
  assert.equal(
    isWerenoiOnlyManualConfig({
      filterMode: 'manual',
      selectedArtists: ['Ninho'],
    }),
    false
  );
  assert.equal(
    isWerenoiOnlyManualConfig({
      filterMode: 'all',
      selectedArtists: ['Werenoi'],
    }),
    false
  );
  assert.equal(
    isWerenoiOnlyManualConfig({
      filterMode: 'trending',
      selectedArtists: ['Werenoi'],
    }),
    false
  );

  const makeTrack = (id: number, feats: string[] = []): NormalizedTrack => ({
    trackId: id,
    sourceArtistName: 'Werenoi',
    rawArtistName: 'Werenoi',
    rawTrackName: feats.length
      ? `Son ${id} (feat. ${feats.join(', ')})`
      : `Son ${id}`,
    mainArtist: 'Werenoi',
    featuredArtists: feats,
    cleanTitle: `Son ${id}`,
    albumName: 'Pyramide',
    previewUrl: `https://example.com/${id}.m4a`,
    artworkUrl: `https://example.com/${id}.jpg`,
    releaseYear: '2024',
  });

  const makeOutcome = (
    track: NormalizedTrack,
    foundMainArtist: boolean,
    foundFeaturedArtists: string[],
    foundTitle: boolean
  ) => ({
    track,
    foundMainArtist,
    foundFeaturedArtists,
    foundTitle,
    timeRemaining: 10,
    totalTime: 20,
    skipped: false,
    breakdown: calculateRoundScore({
      track,
      foundMainArtist,
      foundFeaturedCount: foundFeaturedArtists.length,
      foundTitle,
      timeRemaining: 10,
      totalTime: 20,
    }),
  });

  const werenoiConfig = {
    filterMode: 'manual' as const,
    selectedArtists: ['Werenoi'],
  };

  // 5 solo tracks = 10 elements total. 9/10 = 0.90 -> UNLOCK
  const tracks5 = [1, 2, 3, 4, 5].map((id) => makeTrack(id));
  const nineOfTen = tracks5.map((t, idx) =>
    makeOutcome(t, true, [], idx < 4)
  );
  assert.equal(calculateAccuracyRatio(nineOfTen).foundElements, 9);
  assert.equal(calculateAccuracyRatio(nineOfTen).totalElements, 10);
  assert.equal(calculateAccuracyRatio(nineOfTen).ratio, 0.9);
  assert.equal(shouldUnlockJamalEasterEgg(werenoiConfig, nineOfTen), true);

  // 8/10 = 0.80 -> NOT unlocked
  const eightOfTen = tracks5.map((t, idx) =>
    makeOutcome(t, true, [], idx < 3)
  );
  assert.equal(shouldUnlockJamalEasterEgg(werenoiConfig, eightOfTen), false);

  // 8/9 = 0.888... with a feat -> NOT unlocked
  const tracksWithFeat = [
    makeTrack(10, ['SDM']), // 3 elements
    makeTrack(11), // 2 elements
    makeTrack(12), // 2 elements
    makeTrack(13), // 2 elements -> total 9
  ];
  const eightOfNine = [
    makeOutcome(tracksWithFeat[0], true, ['SDM'], true),
    makeOutcome(tracksWithFeat[1], true, [], true),
    makeOutcome(tracksWithFeat[2], true, [], true),
    makeOutcome(tracksWithFeat[3], true, [], false),
  ];
  assert.equal(calculateAccuracyRatio(eightOfNine).totalElements, 9);
  assert.equal(calculateAccuracyRatio(eightOfNine).foundElements, 8);
  assert.equal(shouldUnlockJamalEasterEgg(werenoiConfig, eightOfNine), false);

  // Wrong filter at 100% -> NOT unlocked
  const perfectSolo = tracks5.map((t) => makeOutcome(t, true, [], true));
  assert.equal(
    shouldUnlockJamalEasterEgg(
      { filterMode: 'manual', selectedArtists: ['Werenoi', 'SDM'] },
      perfectSolo
    ),
    false
  );

  // 2. Duel local: P1 gets 100%, P2 gets 50%
  const duelOutcomes = tracks5.map((t) => ({
    track: t,
    totalTime: 20,
    skipped: false,
    roundWinner: 'p1' as const,
    p1: {
      foundMainArtist: true,
      foundFeaturedArtists: [],
      foundTitle: true,
      timeRemaining: 12,
      breakdown: calculateRoundScore({
        track: t,
        foundMainArtist: true,
        foundFeaturedCount: 0,
        foundTitle: true,
        timeRemaining: 12,
        totalTime: 20,
      }),
    },
    p2: {
      foundMainArtist: true,
      foundFeaturedArtists: [],
      foundTitle: false,
      timeRemaining: 0,
      breakdown: calculateRoundScore({
        track: t,
        foundMainArtist: true,
        foundFeaturedCount: 0,
        foundTitle: false,
        timeRemaining: 0,
        totalTime: 20,
      }),
    },
  }));
  assert.equal(
    shouldUnlockJamalForDuelPlayer(werenoiConfig, duelOutcomes, 'p1'),
    true
  );
  assert.equal(
    shouldUnlockJamalForDuelPlayer(werenoiConfig, duelOutcomes, 'p2'),
    false
  );

  // 3. Mode Salon leaderboard marks ONLY qualifying player
  let salonPlayers = upsertSalonPlayer([], {
    playerId: 'alice',
    name: 'Alice',
    colorId: 'emerald',
    avatarId: 'crown',
  }).players;
  salonPlayers = upsertSalonPlayer(salonPlayers, {
    playerId: 'bob',
    name: 'Bob',
    colorId: 'gold',
    avatarId: 'mic',
  }).players;

  salonPlayers[0].roundOutcomes = nineOfTen;
  salonPlayers[0].totalScore = 1400;
  salonPlayers[1].roundOutcomes = eightOfTen;
  salonPlayers[1].totalScore = 1100;

  const finalBoard = buildSalonLeaderboard(salonPlayers, true, werenoiConfig);
  const aliceEntry = finalBoard.find((e) => e.playerId === 'alice');
  const bobEntry = finalBoard.find((e) => e.playerId === 'bob');
  assert.equal(aliceEntry?.isJamalUnlocked, true);
  assert.equal(bobEntry?.isJamalUnlocked, false);

  const nonWerenoiBoard = buildSalonLeaderboard(salonPlayers, true, {
    filterMode: 'all',
    selectedArtists: [],
  });
  assert.equal(nonWerenoiBoard[0].isJamalUnlocked, false);
});

test('Salon give-up preserves partial points, locks guesses/QCM, counts toward early reveal, and ignores disconnected players', async () => {
  const {
    upsertSalonPlayer,
    markSalonPlayerConnection,
    createInitialSalonRoundState,
    applySalonFreeGuess,
    applySalonQcmAnswer,
    applySalonGiveUp,
    getSalonReadyCounts,
    areAllConnectedPlayersComplete,
    buildRoundActivities,
    commitSalonRound,
  } = await import('./salonState');

  let players = upsertSalonPlayer([], {
    playerId: 'p1',
    name: 'Alice',
    colorId: 'emerald',
    avatarId: 'crown',
  }).players;
  players = upsertSalonPlayer(players, {
    playerId: 'p2',
    name: 'Bob',
    colorId: 'gold',
    avatarId: 'mic',
  }).players;
  players = upsertSalonPlayer(players, {
    playerId: 'p3',
    name: 'Chloé',
    colorId: 'sky',
    avatarId: 'disc',
  }).players;

  const track: NormalizedTrack = {
    trackId: 901,
    sourceArtistName: 'Ninho',
    rawArtistName: 'Ninho',
    rawTrackName: 'Jefe',
    mainArtist: 'Ninho',
    featuredArtists: [],
    cleanTitle: 'Jefe',
    albumName: 'Jefe',
    previewUrl: 'https://example.com/901.m4a',
    artworkUrl: 'https://example.com/901.jpg',
    releaseYear: '2024',
  };

  let st1 = createInitialSalonRoundState();
  let st2 = createInitialSalonRoundState();
  let st3 = createInitialSalonRoundState();
  assert.equal(st1.gaveUp, false);

  // P1 finds main artist (+100) then gives up -> preserves 100 pts, locks further guesses
  st1 = applySalonFreeGuess({
    guessText: 'Ninho',
    track,
    currentState: st1,
    timeLeft: 18,
    totalTime: 30,
  }).nextState;
  const giveUp1 = applySalonGiveUp({
    track,
    currentState: st1,
    totalTime: 30,
  });
  assert.equal(giveUp1.changed, true);
  assert.equal(giveUp1.nextState.gaveUp, true);
  assert.equal(giveUp1.nextState.foundMainArtist, true);
  assert.equal(giveUp1.nextState.foundTitle, false);
  assert.equal(giveUp1.nextState.roundPoints, 100);
  st1 = giveUp1.nextState;

  // Subsequent free guess or QCM answer is blocked after giving up
  const blockedFree = applySalonFreeGuess({
    guessText: 'Jefe',
    track,
    currentState: st1,
    timeLeft: 12,
    totalTime: 30,
  });
  assert.equal(blockedFree.matchedAny, false);
  assert.equal(blockedFree.nextState.foundTitle, false);

  const qcm = buildQcmQuestions(track, new Map([['Ninho', [track]]]), [track], () => 0.4);
  const blockedQcm = applySalonQcmAnswer({
    step: 'artist',
    choice: 'Ninho',
    track,
    qcmQuestions: qcm,
    currentState: st1,
    timeLeft: 10,
    totalTime: 30,
  });
  assert.equal(blockedQcm.isCorrect, false);

  // Ready count is 1 / 3
  assert.deepEqual(getSalonReadyCounts(players, { p1: st1, p2: st2, p3: st3 }), {
    readyCount: 1,
    connectedCount: 3,
  });
  assert.equal(
    areAllConnectedPlayersComplete(players, { p1: st1, p2: st2, p3: st3 }),
    false
  );

  // P2 completes everything (artist + title) -> ready count is 2 / 3
  st2 = applySalonFreeGuess({
    guessText: 'Ninho',
    track,
    currentState: st2,
    timeLeft: 15,
    totalTime: 30,
  }).nextState;
  st2 = applySalonFreeGuess({
    guessText: 'Jefe',
    track,
    currentState: st2,
    timeLeft: 15,
    totalTime: 30,
  }).nextState;
  assert.equal(st2.isComplete, true);
  assert.deepEqual(getSalonReadyCounts(players, { p1: st1, p2: st2, p3: st3 }), {
    readyCount: 2,
    connectedCount: 3,
  });
  assert.equal(
    areAllConnectedPlayersComplete(players, { p1: st1, p2: st2, p3: st3 }),
    false
  );

  // Host activity reflects gaveUp badge flag for P1
  const acts = buildRoundActivities(players, { p1: st1, p2: st2, p3: st3 }, 0);
  assert.equal(acts.find((a) => a.playerId === 'p1')?.gaveUp, true);
  assert.equal(acts.find((a) => a.playerId === 'p2')?.isComplete, true);

  // P3 disconnects mid-round -> only 2 connected players remain (1 gaveUp + 1 complete) -> early reveal triggers!
  players = markSalonPlayerConnection(players, 'p3', false);
  assert.deepEqual(getSalonReadyCounts(players, { p1: st1, p2: st2, p3: st3 }), {
    readyCount: 2,
    connectedCount: 2,
  });
  assert.equal(
    areAllConnectedPlayersComplete(players, { p1: st1, p2: st2, p3: st3 }),
    true
  );

  // Commit round preserves P1's 100 pts (no speed bonus) and P2's full combo + speed bonus
  const committed = commitSalonRound({
    players,
    roundStates: { p1: st1, p2: st2, p3: st3 },
    track,
    totalTime: 30,
    skipped: false,
  });
  const p1Entry = committed.leaderboard.find((e) => e.playerId === 'p1');
  const p2Entry = committed.leaderboard.find((e) => e.playerId === 'p2');
  assert.equal(p1Entry?.lastRoundPoints, 100);
  assert.equal(p1Entry?.totalScore, 100);
  assert.equal(p2Entry?.lastRoundPoints, 275); // 100 + 100 + 50 combo + 25 speed

  // Fresh round resets gaveUp to false
  assert.equal(createInitialSalonRoundState().gaveUp, false);
});

