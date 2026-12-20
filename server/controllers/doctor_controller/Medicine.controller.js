const medicineModel = require("../../models/admin_model/AdminMedicine.model");

const isPositiveInteger = (value) =>
    typeof value === "string" && /^[1-9]\d*$/.test(value);

exports.GetMedicines = async (req, res) => {
    const { page = "1", limit = "100", search = "" } = req.query;

    if (
        !isPositiveInteger(page) ||
        !isPositiveInteger(limit) ||
        Number(limit) > 100 ||
        typeof search !== "string"
    ) {
        return res.status(400).json({
            success: false,
            message: "page phải là số nguyên dương, limit từ 1 đến 100, search phải là chuỗi",
        });
    }

    try {
        const pageNumber = Number(page);
        const pageSize = Number(limit);
        const result = await medicineModel.getAll({
            search: search.trim(),
            onlyActive: true,
            limit: pageSize,
            offset: (pageNumber - 1) * pageSize,
        });

        return res.status(200).json({
            success: true,
            data: result.rows,
            pagination: {
                page: pageNumber,
                limit: pageSize,
                total: result.total,
                total_pages: Math.ceil(result.total / pageSize),
            },
        });
    } catch (error) {
        console.error("DoctorMedicine:", error.message);
        return res.status(500).json({
            success: false,
            message: "Lỗi server khi tải danh mục thuốc",
        });
    }
};
