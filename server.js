require('dotenv').config();
const path = require('path');
const express = require('express');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-6';
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } });
const limiter = rateLimit({
  windowMs: 60_000, limit: 10,
  message: { error: 'Too many scans just now. Wait a minute and try again.' },
});

const PROMPT = 'Examine this plant photo for disease, pests or deficiency. Reply with only JSON: {"isPlant":bool,"clear":bool,"plant":string,"condition":string (disease name, or "Healthy"),"confidence":"High"|"Medium"|"Low","signs":[string],"care":[string]}. Use short plain English. Do not guess if the photo is unclear. No pesticide doses.';

app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/scan', limiter, upload.single('photo'), async (req, res) => {
  if (!client) return res.status(503).json({ error: 'The server has no API key yet.' });
  if (!req.file || req.file.mimetype !== 'image/jpeg') {
    return res.status(400).json({ error: 'Send a JPG photo.' });
  }
  try {
    const reply = await client.messages.create({
      model: MODEL,
      max_tokens: 4000,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: req.file.buffer.toString('base64') } },
        { type: 'text', text: PROMPT },
      ] }],
    });
    const text = reply.content.filter(b => b.type === 'text').map(b => b.text).join('');
    res.json(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
  } catch (err) {
    console.error(err.message);
    res.status(502).json({ error: 'The scan failed. Please try again.' });
  }
});

app.use((err, req, res, next) => {
  res.status(400).json({ error: 'That photo could not be uploaded. Try a smaller one.' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Plant Lens: http://localhost:${port}`));
