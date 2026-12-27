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
  RawRssTopSongsResponse,
  cleanTrackTitle,
  dedupeNormalizedTracks,
  filterRecentTracks,
  isPreferredTrendingGenre,
  matchesGroupBArtist,
  parseGenericItunesTracks,
  parseItunesTracksForArtist,
  parseRssTopSongsFeed,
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

test('Trending TikTok FR pool has 28 artists and aliases match cleanly', () => {
  assert.equal(TRENDING_TIKTOK_FR_ARTIST_NAMES.length, 28);
  assert.equal(TRENDING_TIKTOK_FR_CATALOG.length, 28);
  assert.equal(getEligibleArtists('trending', []).length, 28);
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Theodora'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Aya Nakamura'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Nono La Grinta'));
  assert.ok(TRENDING_TIKTOK_FR_ARTIST_NAMES.includes('Jungeli'));

  // Aliases & tolerance for Trending artists
  assert.equal(isFuzzyMatch('aya', 'Aya Nakamura', true), true);
  assert.equal(isFuzzyMatch('nono', 'Nono La Grinta', true), true);
  assert.equal(isFuzzyMatch('theodora', 'Theodora', true), true);
  assert.equal(isFuzzyMatch('keblack', 'Keblack', true), true);
});

test('parseRssTopSongsFeed extracts audio/x-m4a previews, collects lookupIds, and prioritizes urban/FR genres', () => {
  assert.equal(isPreferredTrendingGenre('Hip-Hop/Rap'), true);
  assert.equal(isPreferredTrendingGenre('Pop'), true);
  assert.equal(isPreferredTrendingGenre('Afrobeats'), true);
  assert.equal(isPreferredTrendingGenre('Musique française'), true);
  assert.equal(isPreferredTrendingGenre('Classical'), false);

  const mockRss: RawRssTopSongsResponse = {
    feed: {
      entry: [
        // 1. Classical genre -> excluded
        {
          id: { attributes: { 'im:id': '1000' } },
          'im:name': { label: 'Symphony No. 5' },
          'im:artist': { label: 'Beethoven' },
          'im:releaseDate': { label: '2025-01-01T00:00:00-07:00' },
          category: { attributes: { term: 'Classical' } },
          link: {
            attributes: {
              rel: 'enclosure',
              type: 'audio/x-m4a',
              href: 'https://audio-ssl.itunes.apple.com/symphony.m4a',
            },
          },
        },
        // 2. Older preferred genre track with m4a preview
        {
          id: { attributes: { 'im:id': '2001' } },
          'im:name': { label: 'Old Hit' },
          'im:artist': { label: 'Gims' },
          'im:releaseDate': { label: '2018-05-01T00:00:00-07:00' },
          category: { attributes: { term: 'Pop' } },
          link: [
            {
              attributes: {
                rel: 'enclosure',
                type: 'audio/x-m4a',
                href: 'https://audio-ssl.itunes.apple.com/oldhit.m4a',
              },
            },
          ],
        },
        // 3. Recent Hip-Hop/Rap track with feat & m4a preview (should be prioritized before #2)
        {
          id: { attributes: { 'im:id': '2002' } },
          'im:name': { label: 'Spider (feat. Dystinct)' },
          'im:artist': { label: 'Gims' },
          'im:collection': { 'im:name': { label: 'Le Nord se souvient' } },
          'im:image': [{ label: 'https://is1-ssl.mzstatic.com/image/170x170bb.jpg' }],
          'im:releaseDate': { label: '2024-06-15T00:00:00-07:00' },
          category: { attributes: { term: 'Hip-Hop/Rap' } },
          link: [
            { attributes: { rel: 'alternate', type: 'text/html', href: 'https://music.apple.com/fr/2002' } },
            {
              attributes: {
                rel: 'enclosure',
                type: 'audio/x-m4a',
                href: 'https://audio-ssl.itunes.apple.com/spider.m4a',
              },
            },
          ],
        },
        // 4. Recent Afrobeats entry without m4a enclosure -> queued in lookupIds
        {
          id: { attributes: { 'im:id': '2003' } },
          'im:name': { label: 'Petit génie' },
          'im:artist': { label: 'Jungeli' },
          'im:releaseDate': { label: '2024-02-10T00:00:00-07:00' },
          category: { attributes: { term: 'Afrobeats' } },
          link: [{ attributes: { rel: 'alternate', type: 'text/html', href: 'https://music.apple.com/fr/2003' } }],
        },
      ],
    },
  };

  const parsed = parseRssTopSongsFeed(mockRss);
  assert.equal(parsed.tracks.length, 2);
  // Recent Hip-Hop/Rap track comes first
  assert.equal(parsed.tracks[0].trackId, 2002);
  assert.equal(parsed.tracks[0].cleanTitle, 'Spider');
  assert.equal(parsed.tracks[0].mainArtist, 'Gims');
  assert.deepEqual(parsed.tracks[0].featuredArtists, ['Dystinct']);
  assert.equal(parsed.tracks[0].artworkUrl, 'https://is1-ssl.mzstatic.com/image/600x600bb.jpg');
  // Older preferred genre track comes second
  assert.equal(parsed.tracks[1].trackId, 2001);
  // Entry without enclosure is queued for lookup
  assert.deepEqual(parsed.lookupIds, [2003]);
});

test('parseGenericItunesTracks, filterRecentTracks, and dedupeNormalizedTracks clean Trending pools', () => {
  const raw: RawItunesItem[] = [
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 3001,
      artistName: 'Theodora',
      trackName: 'KONGOLESE SOUS BBL',
      collectionName: 'BAD BOY LOVESTORY',
      previewUrl: 'https://audio-ssl.itunes.apple.com/3001.m4a',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/100x100bb.jpg',
      releaseDate: '2024-11-01T08:00:00Z',
    },
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 3002,
      artistName: 'Theodora',
      trackName: 'KONGOLESE SOUS BBL [Remix]',
      collectionName: 'BAD BOY LOVESTORY',
      previewUrl: 'https://audio-ssl.itunes.apple.com/3002.m4a',
      releaseDate: '2025-01-10T08:00:00Z',
    },
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 3003,
      artistName: 'Theodora',
      trackName: 'Older Song',
      previewUrl: 'https://audio-ssl.itunes.apple.com/3003.m4a',
      releaseDate: '2021-03-01T08:00:00Z',
    },
    {
      wrapperType: 'track',
      kind: 'song',
      trackId: 3004,
      artistName: 'Theodora',
      trackName: 'New Hit 2025',
      previewUrl: 'https://audio-ssl.itunes.apple.com/3004.m4a',
      releaseDate: '2025-02-01T08:00:00Z',
    },
  ];

  const generic = parseGenericItunesTracks(raw);
  // Duplicate remix removed
  assert.equal(generic.length, 3);
  const recent = filterRecentTracks(generic, 2024);
  assert.equal(recent.length, 2);
  assert.ok(recent.every((t) => Number(t.releaseYear) >= 2024));

  // Fallback when no tracks are >= 2024
  const onlyOld = dedupeNormalizedTracks([generic[1]]);
  assert.equal(filterRecentTracks(onlyOld, 2024).length, 1);
});

test('QCM builder draws artist and title distractors from the Trending pool when >= 6 pool artists exist', () => {
  const trendingArtists = [
    'Theodora',
    'Aya Nakamura',
    'Jungeli',
    'Keblack',
    'Tayc',
    'Maureen',
    'Bamby',
  ];
  const pool: NormalizedTrack[] = trendingArtists.map((artist, idx) => ({
    trackId: 9000 + idx,
    sourceArtistName: artist,
    rawArtistName: artist,
    rawTrackName: `Hit ${idx + 1}`,
    mainArtist: artist,
    featuredArtists: idx === 0 ? ['Aya Nakamura'] : [],
    cleanTitle: `Hit ${idx + 1}`,
    albumName: 'Trending',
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
  assert.ok(qcm.artistChoices.includes('Theodora'));
  for (const choice of qcm.artistChoices) {
    assert.ok(
      trendingArtists.includes(choice),
      `Expected artist choice "${choice}" to come from the Trending pool`
    );
  }
  assert.equal(qcm.featChoices.length, 4);
  assert.ok(qcm.featChoices.includes('Aya Nakamura'));
  assert.equal(qcm.titleChoices.length, 4);
  assert.ok(qcm.titleChoices.includes('Hit 1'));
});

