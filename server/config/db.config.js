const mysql = require("mysql2/promise");
require("dotenv").config();
// dotenv tìm theo vị trí hiện tại của tiến trình node
console.log(process.cwd()); // test
console.log("CHECK DB ENV:", {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  db: process.env.DB_NAME,
});
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  port: process.env.DB_PORT || 3306,
  password: process.env.DB_PASSWORD || "Mysql123@...",
  database: process.env.DB_NAME || "hospital",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: "utf8mb4",
});

const testDBCon = async () => {
  try {
    const conn = await pool.getConnection();
    console.log("Kết nối DB thành công");
    conn.release();
  } catch (error) {
    console.error("Kết nối DB thất bại:", {
      code: error.code,
      message: error.message,
    });
  }
};

testDBCon();

module.exports = pool;
