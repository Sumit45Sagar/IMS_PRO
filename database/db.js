const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const { app } = require("electron");

const userDataPath = app.getPath("userData");

const dbPath = path.join(userDataPath, "inventory.db");

console.log("Database Path:", dbPath);

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error("Database error:", err.message);
  } else {
    console.log("Connected to SQLite database");
  }
});

module.exports = db;