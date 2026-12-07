/**
 * Sample starter data (generic departments and common office items with example prices).
 * Procurement can edit the Departments and Catalog sheets freely after Setup.
 */
var SEED_DEPARTMENTS = [
  'Head Office', 'Finance', 'HR', 'Admin', 'IT', 'Sales', 'Marketing',
  'Customer Service', 'Operations', 'Warehouse'
];

// [Code, Item Name, Unit, Unit Price, Category]
var SEED_CATALOG = [
  ['VPP-001', 'Giấy BLC A4 ĐL70', 'Ream', 62000, 'Văn phòng phẩm'],
  ['VPP-002', 'Giấy in', 'Ream', 62900, 'Văn phòng phẩm'],
  ['VPP-003', 'Bút chì kim Pentel A255', 'chiếc', 35000, 'Văn phòng phẩm'],
  ['VPP-004', 'Ruột ghim KW-Trio 23/23', 'hộp', 29500, 'Văn phòng phẩm'],
  ['VPP-005', 'Gỡ ghim Kw-Trio 508B', 'chiếc', 11000, 'Văn phòng phẩm'],
  ['VPP-006', 'Dao trổ Stacom E101', 'chiếc', 18000, 'Văn phòng phẩm'],
  ['VPP-007', 'Giấy nhắn Double A 7,6x7,6cm', 'tập', 8200, 'Văn phòng phẩm'],
  ['VPP-008', 'File trình ký nhựa A4 trắng', 'chiếc', 26000, 'Văn phòng phẩm'],
  ['VPP-009', 'Bút Thiên Long Gel 09 - đen', 'chiếc', 8300, 'Văn phòng phẩm'],
  ['VPP-010', 'Giấy phân trang giấy Pronoti-3', 'chiếc', 15000, 'Văn phòng phẩm'],
  ['VPP-011', 'Giấy phân trang nhựa Pronoti-5', 'chiếc', 13000, 'Văn phòng phẩm'],
  ['VPP-012', 'Giấy nhắn Deli A01703', 'tập', 48000, 'Văn phòng phẩm'],
  ['VPP-013', 'Sơ mi đục lỗ Trà My EH303', 'tập', 77000, 'Văn phòng phẩm'],
  ['VPP-014', 'Ruột ghim số 10 Plus', 'hộp', 3500, 'Văn phòng phẩm'],
  ['VPP-015', 'Ghim dập (đạn ghim) số 10 SS-010 Plus', 'hộp', 3800, 'Văn phòng phẩm'],
  ['VPP-016', 'Kẹp sắt đen Echo 41mm', 'hộp', 16500, 'Văn phòng phẩm'],
  ['VPP-017', 'Kẹp sắt đen Echo 51mm', 'hộp', 25000, 'Văn phòng phẩm'],
  ['VPP-018', 'Kẹp sắt đen Echo 155- 32mm', 'hộp', 10700, 'Văn phòng phẩm'],
  ['VPP-019', 'Dập ghim Plus PS-10E', 'chiếc', 30500, 'Văn phòng phẩm'],
  ['VPP-020', 'Kéo DELI 6009', 'chiếc', 26500, 'Văn phòng phẩm'],
  ['VPP-021', 'Gọt chì Deli 0557 (hồng)', 'chiếc', 10000, 'Văn phòng phẩm'],
  ['VPP-022', 'Bút nhớ dòng Steadtler 364- hồng', 'chiếc', 21000, 'Văn phòng phẩm'],
  ['VPP-023', 'Bút bi Thiên Long 023- xanh', 'chiếc', 4800, 'Văn phòng phẩm'],
  ['VPP-024', 'Sổ lò xo Pgrand A4-100', 'quyển', 25000, 'Văn phòng phẩm'],
  ['VPP-025', 'Băng dính 90Y 5cm', 'cuộn', 17300, 'Văn phòng phẩm'],
  ['VPP-026', 'Pin Panasonic', 'vỉ', 30400, 'Văn phòng phẩm'],
  ['IT-001', 'Bàn phím máy tính Fuhlen L411', 'chiếc', 185000, 'Thiết bị IT'],
  ['IT-002', 'Chuột quang có dây Fuhlen L102', 'chiếc', 145000, 'Thiết bị IT'],
  ['IT-003', 'Chuột không dây Logitech M185', 'chiếc', 250000, 'Thiết bị IT'],
  ['PAN-001', 'Giấy ăn hộp Hapi Tissue', 'hộp', 17600, 'Pantry'],
  ['PAN-002', 'Túi café G7 3in1', 'gói', 165000, 'Pantry'],
  ['PAN-003', 'Cafe G7 hòa tan đen', 'gói', 39800, 'Pantry'],
  ['PAN-004', 'Mì hảo hảo', 'thùng', 150000, 'Pantry'],
  ['PAN-005', 'Mì tôm Omachi', 'thùng', 285000, 'Pantry'],
  ['PAN-006', 'Tương ớt Chinsu 1kg', 'chai', 50000, 'Pantry'],
  ['PAN-007', 'Nước tương Chinsu', 'chai', 30000, 'Pantry'],
  ['PAN-008', 'Nước khoáng Lavie 350ml (24 chai/thùng)', 'thùng', 95000, 'Pantry'],
  ['VS-001', 'Túi PP cuộn - màu đen - 5kg', 'túi', 29500, 'Vệ sinh'],
  ['VS-002', 'Túi PP cuộn - màu đen - 15kg', 'túi', 29500, 'Vệ sinh'],
  ['VS-003', 'Nước lau nhà Sunlight 3.6Kg', 'can', 105000, 'Vệ sinh'],
  ['VS-004', 'Găng tay cao su size M', 'đôi', 22325, 'Vệ sinh']
];

var SEED_SUPPLIER = 'Supplier A';
