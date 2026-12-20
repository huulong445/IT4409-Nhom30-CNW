const db = require("../config/db.config");

const searchIcd10 = async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    let sql = `SELECT code, name_vi, name_en, group_name FROM icd10_codes`;
    const params = [];
    if (q) {
      sql += ` WHERE code LIKE ? OR name_vi LIKE ? OR name_en LIKE ? OR group_name LIKE ?`;
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    sql += ` ORDER BY code ASC LIMIT ?`;
    params.push(limit);

    const [rows] = await db.query(sql, params);
    return res.status(200).json({ success: true, data: rows });
  } catch (error) {
    console.error("searchIcd10:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi tra cứu mã ICD-10",
    });
  }
};

module.exports = { searchIcd10 };
