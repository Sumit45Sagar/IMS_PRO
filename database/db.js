const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const { app } = require("electron");

// Get proper app data path (important for production later)
const dbPath = path.join(app.getPath("userData"), "inventory.db");

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error("Database error:", err.message);
  } else {
    console.log("Connected to SQLite database");
  }
});

module.exports = db;