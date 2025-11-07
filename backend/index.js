const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');

const app = express();
const port = 3000;
const saltRounds = 10;

// Connect to SQLite database
const db = new sqlite3.Database('./database.db', (err) => {
  if (err) {
    console.error(err.message);
  }
  console.log('Connected to the SQLite database.');
});

// Create users table
db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password TEXT,
    thit_balance INTEGER DEFAULT 100
)`);

// Create facebook_accounts table
db.run(`CREATE TABLE IF NOT EXISTS facebook_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    facebook_username TEXT,
    session_cookies TEXT,
    FOREIGN KEY (user_id) REFERENCES users (id)
)`);

app.use(cors());
app.use(express.json());

// --- User Auth APIs ---
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });
    try {
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        db.run(`INSERT INTO users (username, password) VALUES (?, ?)`, [username, hashedPassword], function(err) {
            if (err) return res.status(400).json({ error: 'Username already exists' });
            res.status(201).json({ message: 'User created successfully', userId: this.lastID });
        });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });
    db.get(`SELECT * FROM users WHERE username = ?`, [username], async (err, user) => {
        if (err || !user) return res.status(401).json({ error: 'Invalid credentials' });
        const match = await bcrypt.compare(password, user.password);
        if (match) {
            res.json({ message: 'Login successful', userId: user.id, username: user.username, thit_balance: user.thit_balance });
        } else {
            res.status(401).json({ error: 'Invalid credentials' });
        }
    });
});

// --- Action APIs (for deducting "Thit") ---
const createActionHandler = (cost) => (req, res) => {
    const { username } = req.body;
    if (!username) return res.status(400).json({ error: 'Username is required' });
    db.get(`SELECT thit_balance FROM users WHERE username = ?`, [username], (err, row) => {
        if (err || !row) return res.status(404).json({ error: 'User not found' });
        if (row.thit_balance < cost) return res.status(400).json({ error: 'Not enough "Thit"' });
        const newBalance = row.thit_balance - cost;
        db.run(`UPDATE users SET thit_balance = ? WHERE username = ?`, [newBalance, username], function(err) {
            if (err) return res.status(500).json({ error: 'Failed to update balance' });
            res.json({ message: 'Action successful', new_balance: newBalance });
        });
    });
};

app.post('/api/like-action', createActionHandler(10));
app.post('/api/comment-action', createActionHandler(15));
app.post('/api/share-action', createActionHandler(20));

// --- Facebook Account Management APIs ---
app.post('/api/facebook/add', (req, res) => {
    const { userId, facebookUsername, sessionCookies } = req.body;
    if (!userId || !facebookUsername || !sessionCookies) {
        return res.status(400).json({ error: 'Missing required fields' });
    }
    const cookiesJson = JSON.stringify(sessionCookies);
    db.run(`INSERT INTO facebook_accounts (user_id, facebook_username, session_cookies) VALUES (?, ?, ?)`,
        [userId, facebookUsername, cookiesJson], function(err) {
        if (err) return res.status(500).json({ error: 'Failed to add Facebook account' });
        res.status(201).json({ message: 'Facebook account added', id: this.lastID });
    });
});

app.get('/api/facebook/list/:userId', (req, res) => {
    const { userId } = req.params;
    db.all(`SELECT id, facebook_username FROM facebook_accounts WHERE user_id = ?`, [userId], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Failed to retrieve accounts' });
        res.json(rows);
    });
});

app.delete('/api/facebook/delete/:id', (req, res) => {
    const { id } = req.params;
    db.run(`DELETE FROM facebook_accounts WHERE id = ?`, [id], function(err) {
        if (err) return res.status(500).json({ error: 'Failed to delete account' });
        res.json({ message: 'Account deleted successfully' });
    });
});

// --- Retrieve Cookies for Action ---
app.get('/api/facebook/cookies/:id', (req, res) => {
    const { id } = req.params;
    db.get(`SELECT session_cookies FROM facebook_accounts WHERE id = ?`, [id], (err, row) => {
        if (err || !row) return res.status(404).json({ error: 'Account not found' });
        res.json(JSON.parse(row.session_cookies));
    });
});


app.listen(port, () => {
  console.log(`Server listening at http://localhost:${port}`);
});
