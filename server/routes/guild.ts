import express from 'express';
import {type Request, type Response} from 'express';
import {db} from '../db.ts';
import {
  buyGuildItem,
  claimSeriesBounty,
  claimWeeklyQuest,
  createGuildCharacter,
  deleteGuildCharacter,
  equipGuildItem,
  getSeriesBountiesState,
  getWeeklyQuestsState,
  playWithPetToy,
  setActiveGuildCharacter,
  syncAndBuildGuildState,
  updateGuildProfile,
} from '../gamification.ts';

const router = express.Router();

router.get('/api/guild', (req: Request, res: Response) => {
  let userId = req.query.userId ? String(req.query.userId).trim() : '';
  if (!userId) {
    const firstUser = db
      .prepare('SELECT id FROM kosync_users ORDER BY created_at ASC LIMIT 1')
      .get() as {id: string} | undefined;
    userId = firstUser?.id || '';
  }
  if (!userId) {
    res.status(404).json({error: 'No reader profile found. Create a Kosync account under Settings first.'});
    return;
  }
  try {
    const characterId = req.query.characterId ? String(req.query.characterId).trim() : undefined;
    const guild = syncAndBuildGuildState(userId, characterId || undefined);
    res.json(guild);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.post('/api/guild/characters', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const heroId = String(req.body?.heroId || '').trim();
  if (!userId || !heroId) {
    res.status(400).json({error: 'userId and heroId are required'});
    return;
  }
  try {
    const guild = createGuildCharacter(userId, {
      heroId: heroId as 'scribe' | 'elf' | 'dwarf' | 'mystic',
      characterName:
        typeof req.body?.characterName === 'string' ? req.body.characterName : undefined,
      archetype: req.body?.archetype,
      starterKitId: req.body?.starterKitId,
      skinTone: req.body?.skinTone,
      hairStyle: req.body?.hairStyle,
      hairColor: req.body?.hairColor,
      setActive: req.body?.setActive !== undefined ? Boolean(req.body.setActive) : true,
    });
    res.status(201).json(guild);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.post('/api/guild/characters/:characterId/activate', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const characterId = String(req.params.characterId || '').trim();
  if (!userId || !characterId) {
    res.status(400).json({error: 'userId and characterId are required'});
    return;
  }
  try {
    const guild = setActiveGuildCharacter(userId, characterId);
    res.json(guild);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.delete('/api/guild/characters/:characterId', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || req.query.userId || '').trim();
  const characterId = String(req.params.characterId || '').trim();
  if (!userId || !characterId) {
    res.status(400).json({error: 'userId and characterId are required'});
    return;
  }
  try {
    const guild = deleteGuildCharacter(userId, characterId);
    res.json(guild);
  } catch (err) {
    const msg = (err as Error).message || 'Could not delete character';
    res.status(msg.toLowerCase().includes('not found') ? 404 : 400).json({error: msg});
  }
});

router.patch('/api/guild/profile', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  if (!userId) {
    res.status(400).json({error: 'userId is required'});
    return;
  }
  try {
    const characterId = req.body?.characterId ? String(req.body.characterId).trim() : undefined;
    const guild = updateGuildProfile(userId, {
      characterId: characterId || undefined,
      characterName: req.body?.characterName,
      petSpecies: req.body?.petSpecies,
      petName: req.body?.petName,
      personaEnabled:
        req.body?.personaEnabled !== undefined ? Boolean(req.body.personaEnabled) : undefined,
      dailyGoalMinutes: req.body?.dailyGoalMinutes,
      weeklyGoalPages: req.body?.weeklyGoalPages,
      annualGoalBooks: req.body?.annualGoalBooks,
    });
    res.json(guild);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.post('/api/guild/equip', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const slot = String(req.body?.slot || '').trim();
  const itemId = req.body?.itemId === null || req.body?.itemId === '' ? null : String(req.body?.itemId || '').trim();
  const characterId = req.body?.characterId ? String(req.body.characterId).trim() : undefined;
  if (!userId || !slot) {
    res.status(400).json({error: 'userId and slot are required'});
    return;
  }
  if (!['hat', 'outfit', 'accessory', 'desk_prop', 'backdrop', 'pet_item'].includes(slot)) {
    res.status(400).json({error: 'Invalid equipment slot'});
    return;
  }
  try {
    const guild = equipGuildItem(
      userId,
      slot as 'hat' | 'outfit' | 'accessory' | 'desk_prop' | 'backdrop' | 'pet_item',
      itemId,
      characterId || undefined
    );
    res.json(guild);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.post('/api/guild/store/buy', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const itemId = String(req.body?.itemId || '').trim();
  const characterId = req.body?.characterId ? String(req.body.characterId).trim() : undefined;
  if (!userId || !itemId) {
    res.status(400).json({error: 'userId and itemId are required'});
    return;
  }
  try {
    const guild = buyGuildItem(userId, itemId, characterId || undefined);
    res.json(guild);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.post('/api/guild/pet/play', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const toyItemId = req.body?.toyItemId ? String(req.body.toyItemId).trim() : undefined;
  const characterId = req.body?.characterId ? String(req.body.characterId).trim() : undefined;
  if (!userId) {
    res.status(400).json({error: 'userId is required'});
    return;
  }
  try {
    const result = playWithPetToy(userId, toyItemId, characterId || undefined);
    res.json({guild: result.state, xpEarned: result.xpEarned, message: result.message});
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.get('/api/guild/series-bounties', (req: Request, res: Response) => {
  const userId = req.query.userId ? String(req.query.userId).trim() : null;
  const characterId = req.query.characterId ? String(req.query.characterId).trim() : null;
  try {
    const state = getSeriesBountiesState(userId, characterId);
    res.json(state);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.post('/api/guild/series-bounties/claim', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const seriesName = String(req.body?.seriesName || '').trim();
  const milestoneKey = String(req.body?.milestoneKey || '').trim();
  const characterId = req.body?.characterId ? String(req.body.characterId).trim() : undefined;
  if (!userId || !seriesName || !milestoneKey) {
    res.status(400).json({error: 'userId, seriesName, and milestoneKey are required'});
    return;
  }
  try {
    const result = claimSeriesBounty(userId, seriesName, milestoneKey, characterId || undefined);
    res.json(result);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.get('/api/guild/weekly-quests', (req: Request, res: Response) => {
  let userId = req.query.userId ? String(req.query.userId).trim() : '';
  if (!userId) {
    const firstUser = db
      .prepare('SELECT id FROM kosync_users ORDER BY created_at ASC LIMIT 1')
      .get() as {id: string} | undefined;
    userId = firstUser?.id || '';
  }
  if (!userId) {
    res.status(404).json({error: 'No reader profile found.'});
    return;
  }
  const characterId = req.query.characterId ? String(req.query.characterId).trim() : undefined;
  try {
    const state = getWeeklyQuestsState(userId, characterId || undefined);
    res.json(state);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

router.post('/api/guild/weekly-quests/claim', (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const questId = String(req.body?.questId || '').trim();
  const characterId = req.body?.characterId ? String(req.body.characterId).trim() : undefined;
  if (!userId || !questId) {
    res.status(400).json({error: 'userId and questId are required'});
    return;
  }
  try {
    const result = claimWeeklyQuest(userId, questId, characterId || undefined);
    res.json(result);
  } catch (err) {
    res.status(400).json({error: (err as Error).message});
  }
});

export const guildRouter = router;

