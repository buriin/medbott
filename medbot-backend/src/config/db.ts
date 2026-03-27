import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

export const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "medbot_db",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

export const initDB = async (): Promise<void> => {
  const conn = await pool.getConnection();
  try {
    // Create database if it doesn't exist
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${process.env.DB_NAME || "medbot_db"}\``
    );
    await conn.query(
      `USE \`${process.env.DB_NAME || "medbot_db"}\``
    );

    // Create users table
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        username    VARCHAR(50)  NOT NULL UNIQUE,
        email       VARCHAR(100) NOT NULL UNIQUE,
        password    VARCHAR(255) NOT NULL,
        created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
        updated_at  DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    console.log("[DB] Tables initialized successfully.");
  } finally {
    conn.release();
  }
};