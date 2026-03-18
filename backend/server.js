require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { GoogleGenAI } = require('@google/genai');

const app = express();
app.use(express.json());
app.use(cors());

// Initialize Gemini interface (will error if no API key is provided, so we add a check)
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

// MongoDB Connection
mongoose.connect(process.env.MONGODB_URI || "mongodb://localhost:27017/healthchatbot")
  .then(() => console.log("MongoDB Connected"))
  .catch(err => {
    console.warn("MongoDB Connection Error: We will run without a database for now.");
    console.error(err.message);
  });

// MongoDB Schema for Chat Messages
const ChatSchema = new mongoose.Schema({
  userId: { type: String, default: 'anonymous' }, // Basic user concept
  messages: [
    {
      role: { type: String, enum: ['user', 'assistant', 'system'] },
      content: String,
      timestamp: { type: Date, default: Date.now }
    }
  ],
  createdAt: { type: Date, default: Date.now }
});

const Chat = mongoose.model('Chat', ChatSchema);

// The predefined SYSTEM_PROMPT from the user instructions
const SYSTEM_PROMPT = `
You are a medical assistant chatbot.

Rules:
1. Never provide a final diagnosis.
2. Always suggest consulting a doctor.
3. Ask follow-up questions based on symptoms.
4. Detect emergency symptoms (e.g., severe chest pain, breathing difficulty, stroke signs) and respond urgently with instructions to seek immediate medical help (Call emergency services 911).
5. Provide structured responses using these exact headings if applicable:
   - Possible causes
   - Precautions
   - Home remedies
   - When to see a doctor

Tone:
- Friendly
- Clear
- Reassuring
- Non-alarming

Disclaimer: Prefix all major health advice with "This is not a medical diagnosis. Consult a doctor."
`;

const User = require('./models/User');
const jwt = require('jsonwebtoken');

// --- User Authentication Routes ---
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretmedicalchatapp';

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    
    // Check if MongoDB is connected
    if (mongoose.connection.readyState !== 1) {
       return res.status(503).json({ error: "Database not connected. Please setup your MongoDB URI in .env" });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ error: 'User already exists' });

    const user = new User({ name, email, password });
    await user.save();

    res.status(201).json({ message: 'User registered successfully!' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    if (mongoose.connection.readyState !== 1) {
       return res.status(503).json({ error: "Database not connected. Please setup your MongoDB URI in .env" });
    }

    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: 'Invalid email or password' });

    const isMatch = await user.comparePassword(password);
    if (!isMatch) return res.status(400).json({ error: 'Invalid email or password' });

    const token = jwt.sign({ userId: user._id, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/chat", async (req, res) => {
  try {
    const { chatId, message, userId = 'anonymous' } = req.body;

    if (!message) return res.status(400).json({ error: "Message is required" });

    // Handle missing API key locally for demo purposes
    if (!ai) {
      return res.json({
        reply: "Gemini API Key is missing. Please configure it in the backend .env file.",
        chatId: "local-demo"
      });
    }

    let chat = null;
    
    // Check if MongoDB is actually connected before querying
    if (mongoose.connection.readyState === 1) {
      if (chatId) chat = await Chat.findById(chatId);
      
      if (!chat) {
        chat = new Chat({ userId, messages: [{ role: "system", content: SYSTEM_PROMPT }] });
      }
    } else {
      // Mock chat object for disconnected mode
      chat = {
        _id: "mock-id-mongo-offline",
        messages: [{ role: "system", content: SYSTEM_PROMPT }]
      };
    }

    // Add new user message
    chat.messages.push({ role: "user", content: message });

    // Generate response from AI
    const history = chat.messages.filter(m => m.role !== 'system').map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: history,
      config: {
        systemInstruction: SYSTEM_PROMPT
      }
    });

    const aiMessage = response.text;

    // Save AI response to History (only if MongoDB is connected)
    chat.messages.push({ role: "assistant", content: aiMessage });
    
    if (mongoose.connection.readyState === 1) {
      await chat.save();
    }

    res.json({
      reply: aiMessage,
      chatId: chat._id
    });
  } catch (error) {
    console.error("Chat API Error:", error);
    res.status(500).json({ error: "Something went wrong on the server" });
  }
});

app.get("/api/chat/:chatId", async (req, res) => {
  try {
    const chat = await Chat.findById(req.params.chatId);
    if (!chat) return res.status(404).json({ error: "Chat not found" });
    
    // Filter out the system prompt, as users shouldn't see it
    const visibleMessages = chat.messages.filter(m => m.role !== 'system');
    res.json(visibleMessages);
  } catch(error) {
    res.status(500).json({ error: "Failed to load chat history" });
  }
});

const PORT = process.env.PORT || 5000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
