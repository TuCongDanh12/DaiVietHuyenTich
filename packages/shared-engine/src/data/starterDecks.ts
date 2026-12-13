import type { DeckList } from '../types/card.js';

export const STARTER_DECKS: DeckList[] = [
  {
    id: 'starter_dong_a',
    name: 'Hào Khí Đông A',
    mainDeck: [
      // Chủ lực & Danh tướng (22)
      'CHAR_024', 'CHAR_024', // Trần Hưng Đạo x2
      'CHAR_030', 'CHAR_030', // Quang Trung x2
      'CHAR_020', 'CHAR_020', // Ngô Quyền x2
      'CHAR_023', 'CHAR_023', // Lý Thường Kiệt x2
      'CHAR_029', 'CHAR_029', // Lê Lợi x2
      'CHAR_025', 'CHAR_025', // Phạm Ngũ Lão x2
      'CHAR_026', 'CHAR_026', 'CHAR_026', // Trần Quốc Toản x3
      'CHAR_027', 'CHAR_027', // Yết Kiêu x2
      'CHAR_028', 'CHAR_028', // Dã Tượng x2
      'CHAR_037', 'CHAR_037', // Cao Lỗ x2
      'CHAR_019', // Triệu Quang Phục
      // Phép & Trận Đồ (11)
      'FIELD_004', 'FIELD_004', // Kinh Thành Thăng Long x2
      'SPELL_001', 'SPELL_001', // Hịch Tướng Sĩ x2
      'SPELL_003', // Chiêu Hồn Từ Âm Phủ x1
      'SPELL_004', // Bão Lốc Biển Đông x1
      'SPELL_011', 'SPELL_011', // Thần Tốc Hành Quân x2
      'SPELL_013', // Đốt Trại Địch
      'EQUIP_002', 'EQUIP_002', // Gươm Thuận Thiên x2
      // Bẫy (7)
      'TRAP_001', 'TRAP_001', 'TRAP_001', // Trận Cọc Bạch Đằng x3
      'TRAP_004', 'TRAP_004', // Vườn Không Nhà Trống x2
      'TRAP_005', 'TRAP_005', // Phản Gián Kế x2
    ],
    extraDeck: ['EXTRA_001'],
  },
  {
    id: 'starter_lac_hong',
    name: 'Tản Viên & Lạc Hồng',
    mainDeck: [
      // Tứ Bất Tử, Thượng Thần & Linh Thú (23)
      'CHAR_001', // Lạc Long Quân (max 1)
      'CHAR_002', // Âu Cơ (max 1)
      'CHAR_003', 'CHAR_003', // Sơn Tinh x2
      'CHAR_004', 'CHAR_004', // Thánh Gióng x2
      'CHAR_005', 'CHAR_005', // Chử Đồng Tử x2
      'CHAR_006', 'CHAR_006', // Tiên Dung x2
      'CHAR_008', // Thần Kim Quy
      'CHAR_013', 'CHAR_013', // Hùng Vương Thứ Nhất x2
      'CHAR_067', 'CHAR_067', 'CHAR_067', // Ngựa Sắt Phù Đổng x3
      'CHAR_068', 'CHAR_068', // Voi Chín Ngà x2
      'CHAR_069', 'CHAR_069', // Gà Chín Cựa x2
      'CHAR_073', 'CHAR_073', 'CHAR_073', // Cá Chép Hóa Rồng x3
      // Phép, Trang Bị & Trận Đồ (12)
      'SPELL_002', 'SPELL_002', 'SPELL_002', // Hợp Bích Huyền Tích x3
      'SPELL_009', 'SPELL_009', // Trống Đồng Đông Sơn x2
      'SPELL_006', 'SPELL_006', // Mâm Ngũ Quả x2
      'FIELD_001', 'FIELD_001', // Núi Tản Viên x2
      'EQUIP_001', // Nỏ Thần
      'EQUIP_003', 'EQUIP_003', // Roi Sắt Phù Đổng x2
      // Bẫy (5)
      'TRAP_002', 'TRAP_002', // Hầm Chông Rừng Sâu x2
      'TRAP_005', // Phản Gián Kế
      'TRAP_007', 'TRAP_007', // Lưới Thiên La Địa Võng x2
    ],
    extraDeck: ['EXTRA_001', 'EXTRA_002'],
  },
  {
    id: 'starter_bach_quy',
    name: 'Bách Quỷ Dạ Hành',
    mainDeck: [
      // Yêu Ma & Ác Nhân (23)
      'CHAR_075', 'CHAR_075', // Thủy Tinh x2
      'CHAR_077', 'CHAR_077', // Hồ Tinh x2
      'CHAR_078', 'CHAR_078', // Mộc Tinh x2
      'CHAR_087', 'CHAR_087', // Thần Trùng x2
      'CHAR_079', 'CHAR_079', // Chằn Tinh x2
      'CHAR_080', 'CHAR_080', // Đại Bàng Tinh x2
      'CHAR_081', 'CHAR_081', // Ma Da x2
      'CHAR_083', 'CHAR_083', // Ma Xó x2
      'CHAR_084', 'CHAR_084', // Quỷ Nhập Tràng x2
      'CHAR_086', 'CHAR_086', // Ma Lai x2
      'CHAR_094', 'CHAR_094', // Bá Kiến x2
      'CHAR_095', // Lý Cường
      // Phép & Trận Đồ (10)
      'SPELL_002', 'SPELL_002', // Hợp Bích Huyền Tích x2
      'SPELL_005', 'SPELL_005', // Sét Đánh Thiên Lôi x2
      'SPELL_007', 'SPELL_007', // Chén Rượu Thề x2
      'FIELD_005', 'FIELD_005', // Rừng Thiêng Nước Độc x2
      'FIELD_006', 'FIELD_006', // Âm Tào Địa Phủ x2
      // Bẫy (7)
      'TRAP_003', 'TRAP_003', // Bùa Trấn Yểm x2
      'TRAP_010', 'TRAP_010', // Bóng Đêm Yêu Giới x2
      'TRAP_011', 'TRAP_011', // Cầu Nại Hà x2
      'TRAP_012', // Mưu Hèn Kế Bẩn
    ],
    extraDeck: ['EXTRA_003'],
  },
  {
    id: 'starter_co_tich',
    name: 'Cổ Tích & Văn Học Biến Hóa',
    mainDeck: [
      // Cổ Tích & Văn Học (24)
      'CHAR_043', 'CHAR_043', // Thạch Sanh x2
      'CHAR_044', 'CHAR_044', 'CHAR_044', // Cô Tấm x3
      'CHAR_046', 'CHAR_046', // Mai An Tiêm x2
      'CHAR_051', 'CHAR_051', // Ông Bụt Hand Trap x2
      'CHAR_053', 'CHAR_053', // Người Em Cây Khế x2
      'CHAR_071', 'CHAR_071', // Chim Ăn Khế x2
      'CHAR_057', 'CHAR_057', // Lục Vân Tiên x2
      'CHAR_033', 'CHAR_033', // Trạng Quỳnh x2
      'CHAR_061', 'CHAR_061', // Chí Phèo x2
      'CHAR_062', 'CHAR_062', // Thị Nở x2
      'CHAR_063', // Lão Hạc
      'CHAR_064', 'CHAR_064', // Cậu Vàng Hand Trap x2
      // Phép & Trang Bị (11)
      'SPELL_006', 'SPELL_006', // Mâm Ngũ Quả x2
      'SPELL_008', 'SPELL_008', // Phép Thanh Tẩy x2
      'SPELL_010', 'SPELL_010', // Cờ Lau Tập Trận x2
      'SPELL_012', // Khắc Nhập Khắc Xuất
      'SPELL_014', // Bát Cháo Giải Độc
      'EQUIP_004', // Đàn Thần Thạch Sanh
      'EQUIP_005', // Niêu Cơm Thạch Sanh
      'EQUIP_008', // Hồ Lô Hút Yêu
      // Bẫy (5)
      'TRAP_006', 'TRAP_006', // Lời Nguyền Mỵ Châu x2
      'TRAP_008', // Gậy Ông Đập Lưng Ông
      'TRAP_009', 'TRAP_009', // Tức Nước Vỡ Bờ x2
    ],
    extraDeck: [],
  },
];
