
# TECHNICAL SPECIFICATION & MASTER PROMPT: GAME THẺ BÀI WEB PvP "ĐẠI VIỆT HUYỀN TÍCH"

Bạn là **Principal Game Engineer & Senior Full-Stack TypeScript Architect**. Nhiệm vụ của bạn là thiết kế và lập trình hoàn chỉnh từ đầu đến cuối tựa game thẻ bài chiến thuật đối kháng chơi trực tiếp trên trình duyệt web mang tên **"Đại Việt Huyền Tích"** — lấy cơ chế cốt lõi của *Yu-Gi-Oh!* kết hợp hệ thống nhân vật, điển tích, phép thuật và cạm bẫy 100% Việt Nam.

Mục tiêu cốt lõi của sản phẩm (Scope):

* **Mở khóa sẵn 100% kho bài (143 lá)** ngay khi vào web — **KHÔNG** xây dựng cửa hàng, tiền tệ, gacha, hệ thống cày cấp hay đăng nhập/database phức tạp.
* Người chơi vào web là có thể **tự do tạo, chỉnh sửa, lưu nhiều bộ bài cá nhân** từ toàn bộ kho bài và đem vào đấu ngay.
* Hỗ trợ **Tạo Phòng / Vào Phòng qua mã phòng hoặc link mời để đấu PvP trực tuyến với bạn bè** theo thời gian thực (chống soi bài đối thủ ở tầng server).
* Có thêm chế độ **Đấu Máy (Solo Test Deck)** để người chơi tự thử bộ bài mới xếp khi chưa có bạn online.
* Hệ thống hiển thị ảnh lá bài theo cơ chế **Hybrid**: tự động ưu tiên ảnh vẽ thật `/cards/{id}.webp`, tự động chuyển sang đồ họa SVG nghệ thuật sinh bằng code nếu chưa có file ảnh, kèm script xuất prompt để tạo hàng loạt ảnh AI đồng bộ phong cách.

---

## 1. KIẾN TRÚC MONOREPO & TECH STACK

Bắt buộc sử dụng kiến trúc **Monorepo (npm/pnpm workspaces)** để dùng chung 100% mã nguồn Game Engine giữa Backend (xử lý luật chơi thật & chống gian lận) và Frontend (hiển thị, kiểm tra hợp lệ trước khi gửi lệnh, chạy chế độ Solo Test):

```text
dai-viet-huyen-tich/
├── package.json                      # Workspaces config + scripts chạy đồng thời web & server
├── packages/
│   └── shared-engine/                # 100% Pure TypeScript (KHÔNG import React hay Socket.io)
│       ├── src/
│       │   ├── types/
│       │   │   ├── card.ts           # Định nghĩa CardDefinition, CardInstance, Effect
│       │   │   ├── gameState.ts      # GameState, PlayerState, Zone, ChainLink
│       │   │   ├── actions.ts        # Discriminated union mọi hành động hợp lệ của người chơi
│       │   │   ├── events.ts         # VisualEvent[] cho hàng đợi animation
│       │   │   └── socket.ts         # Contract payload Client <-> Server
│       │   ├── data/
│       │   │   ├── characters.ts     # 100 Nhân vật Việt Nam (CHAR_001 -> CHAR_100)
│       │   │   ├── extraDeck.ts      # 3 Bài Hợp Bích Huyền Giới (EXTRA_001 -> EXTRA_003)
│       │   │   ├── spells.ts         # 14 Phép Thường/Tức Thời/Vĩnh Cửu + 8 Trang Bị + 6 Trận Đồ
│       │   │   ├── traps.ts          # 12 Bài Bẫy Thường/Vĩnh Cửu/Phản Kích
│       │   │   ├── starterDecks.ts   # 4 Bộ bài mẫu chuẩn 40 lá (+ Extra Deck)
│       │   │   └── registry.ts       # Map tra cứu O(1) theo cardId & hàm validateDeck()
│       │   ├── engine/
│       │   │   ├── init.ts           # Khởi tạo trận đấu, xáo bài Fisher-Yates, rút 5 lá đầu
│       │   │   ├── reducer.ts        # Hàm thuần dispatch(state, action) -> { nextState, events, error }
│       │   │   ├── phases.ts         # Máy trạng thái 6 pha (DRAW -> END)
│       │   │   ├── stats.ts          # Tính chỉ số động (Base + Aura + Equip + Field + Temp)
│       │   │   ├── combat.ts         # Giao tranh, Ngũ Hành tương khắc, xuyên thủ, battle replay
│       │   │   ├── chain.ts          # Stack LIFO, Spell Speed 1/2/3, cửa sổ chuyển quyền phản kích
│       │   │   ├── primitives.ts     # Thư viện hàm hiệu ứng nguyên tử (draw, destroy, banish, steal...)
│       │   │   ├── effectResolver.ts # Đăng ký và thực thi toàn bộ hiệu ứng 143 lá bài
│       │   │   ├── sanitizer.ts      # Bộ lọc Fog of War che thông tin ẩn theo từng playerId
│       │   │   └── aiBot.ts          # Bot AI cơ bản cho chế độ Solo Test Deck
│       │   └── index.ts
│       └── tests/                    # Bộ Unit Test bằng Vitest (luật chơi, chain, combat, sanitizer)
├── apps/
│   ├── server/                       # Node.js + Express + Socket.io (Authoritative Game Server)
│   │   └── src/
│   │       ├── index.ts              # HTTP + WebSocket server, CORS, healthcheck
│   │       ├── roomManager.ts        # Quản lý phòng (Mã 6 ký tự), kết nối lại, dọn phòng rỗng
│   │       ├── matchController.ts    # Giữ GameState thật, chạy turn timer, gọi engine & phát state đã lọc
│   │       └── rateLimiter.ts        # Chống spam packet socket
│   └── web/                          # React 19 + TypeScript (Strict) + Vite + Tailwind + Framer Motion
│       ├── public/
│       │   └── cards/                # Thư mục thả ảnh vẽ tay/AI dạng CHAR_001.webp (tùy chọn)
│       └── src/
│           ├── pages/
│           │   ├── HomePage.tsx      # Trang chủ gọn: Tạo/Vào Phòng, Xếp Bài, Đấu Thử AI
│           │   ├── DeckBuilderPage.tsx # Xưởng tự tạo & quản lý bộ bài từ toàn bộ 143 lá
│           │   ├── RoomLobbyPage.tsx # Phòng chờ 2 người: Copy link, chọn bộ bài, Sẵn sàng
│           │   └── DuelArenaPage.tsx # Bàn đấu chính (dùng chung cho cả PvP Online & Solo AI)
│           ├── components/
│           │   ├── card/             # CardFrame3D, HybridCardArt, ProceduralSvgArt, CardInspector
│           │   ├── board/            # DuelBoard, MonsterZone, SpellTrapZone, GraveyardModal, PhaseBar
│           │   ├── modals/           # TargetPickerModal, TributeModal, ChainPromptModal, GameOverModal
│           │   └── effects/          # AnimationOverlay, ChainStackOverlay, FloatingDamageText
│           ├── stores/
│           │   ├── deckStore.ts      # CRUD bộ bài lưu trong localStorage + Import/Export Base64
│           │   └── matchStore.ts     # Kết nối Socket.io (PvP) hoặc local engine (Solo) + Animation Queue
│           └── audio/
│               └── soundEngine.ts    # Web Audio API synth tạo SFX (rút bài, trống đồng, sét, bẫy, va chạm)
└── scripts/
    └── export-art-prompts.ts         # Script sinh file art-prompts.json chuẩn cho toàn bộ 143 lá bài

```

### Quy tắc kỹ thuật bắt buộc

* **TypeScript Strict Mode** ở toàn bộ workspace (`strict: true`, `noUncheckedIndexedAccess: true`, tuyệt đối cấm dùng `any`).
* Mọi logic trong `packages/shared-engine` phải là **Pure Function** (bất biến, có thể sử dụng `immer` hoặc clone cấu trúc rõ ràng), không phụ thuộc `window`, `document`, `Math.random()` trực tiếp không kiểm soát (truyền seed/RNG khi test).
* Không để trống hiệu ứng với `// TODO`. Mọi lá bài trong danh sách 143 lá đều phải chạy thật thông qua thư viện `primitives.ts`.

---

## 2. THIẾT KẾ DATA SCHEMA & ENGINE TYPES (`packages/shared-engine`)

Định nghĩa chuẩn các kiểu dữ liệu sau trong `packages/shared-engine/src/types/`:

```typescript
// --- CARD DEFINITIONS ---
export type ElementType = 'KIM' | 'MOC' | 'THUY' | 'HOA' | 'THO' | 'THAN' | 'MA';
export type Alignment = 'THIEN' | 'TRUNG_LAP' | 'AC';
export type CardCategory = 'CHARACTER' | 'EXTRA_CHARACTER' | 'SPELL' | 'TRAP';
export type SpellSubType = 'NORMAL' | 'QUICK_PLAY' | 'CONTINUOUS' | 'EQUIP' | 'FIELD';
export type TrapSubType = 'NORMAL' | 'CONTINUOUS' | 'COUNTER';
export type Rarity = 'N' | 'R' | 'SR' | 'UR' | 'SSR';

export type EffectTrigger =
  | 'ON_SUMMON'           // Khi triệu hồi thành công
  | 'ON_FLIP'             // Khi lật ngửa từ thế úp
  | 'ON_ATTACK_DECLARE'   // Khi tuyên bố tấn công
  | 'ON_BEING_ATTACKED'   // Khi bị nhắm làm mục tiêu tấn công
  | 'ON_DAMAGE_CALC'      // Trong bước tính sát thương
  | 'ON_DESTROY_ENEMY'    // Khi tiêu diệt bài địch trong giao tranh
  | 'ON_DESTROYED'        // Khi bản thân bị phá hủy
  | 'ON_LEAVE_FIELD'      // Khi rời khỏi sân
  | 'ON_SEND_TO_GY'       // Khi xuống Âm Phủ
  | 'IGNITION'            // Chủ động kích hoạt ở Main Phase (Tốc độ 1)
  | 'QUICK_EFFECT'        // Hiệu ứng nhanh (Tốc độ 2, dùng được ở lượt địch)
  | 'HAND_TRAP'           // Kích hoạt từ trên tay để phản ứng (Tốc độ 2)
  | 'CONTINUOUS_AURA'     // Hiệu ứng duy trì khi ngửa trên sân
  | 'ON_PHASE_START'      // Đầu Standby / End Phase
  | 'ON_OPPONENT_ACTION'; // Kích hoạt bẫy khi đối thủ triệu hồi / dùng phép / gây sát thương

export interface CardDefinition {
  id: string;                 // VD: "CHAR_001", "EXTRA_001", "SPELL_001", "TRAP_001", "FIELD_001"
  name: string;
  category: CardCategory;
  subType?: SpellSubType | TrapSubType;
  alignment?: Alignment;
  element?: ElementType;
  level?: number;             // 1 - 10 sao (chỉ áp dụng cho CHARACTER / EXTRA_CHARACTER)
  baseAtk?: number;
  baseDef?: number;
  rarity: Rarity;
  maxCopies: 1 | 3;           // 1 cho Thần Thoại / Giới Hạn, 3 cho bài thường
  tags: string[];             // VD: ["TU_BAT_TU", "ANH_HUNG", "DANH_TUONG", "YEU_MA", "LINH_THU"]
  fusionMaterials?: string;   // Mô tả điều kiện Hợp Bích (cho EXTRA_CHARACTER)
  lore: string;               // Tích cổ ngắn gọn
  effectText: string;         // Mô tả hiệu ứng rõ ràng cho người chơi
  artPrompt: string;          // Mô tả tiếng Anh phục vụ script sinh ảnh AI hàng loạt
}

// --- RUNTIME CARD INSTANCE ---
export type ZoneType =
  | 'DECK' | 'EXTRA_DECK' | 'HAND'
  | 'MONSTER_ZONE' | 'SPELL_TRAP_ZONE' | 'FIELD_ZONE'
  | 'GRAVEYARD' | 'BANISHED';

export type BattlePosition = 'FACE_UP_ATK' | 'FACE_UP_DEF' | 'FACE_DOWN_DEF' | 'FACE_UP' | 'FACE_DOWN';

export interface StatModifier {
  id: string;
  sourceInstanceId: string;
  atkDelta: number;
  defDelta: number;
  expiresAt?: 'END_OF_TURN' | 'END_OF_DAMAGE_STEP' | 'PERMANENT' | 'WHILE_SOURCE_FACE_UP';
}

export interface CardInstance {
  instanceId: string;         // UUID duy nhất trong trận
  cardId: string;             // Tham chiếu tới CardDefinition.id
  ownerId: string;            // Chủ sở hữu gốc (để biết trả về Âm Phủ nào)
  controllerId: string;       // Người đang kiểm soát (hỗ trợ hiệu ứng cướp bài)
  zone: ZoneType;
  slotIndex?: number;         // 0..4 cho MONSTER_ZONE và SPELL_TRAP_ZONE
  position: BattlePosition;
  turnPlacedOnField: number;  // Chặn kích hoạt Bẫy vừa đặt trong lượt / chặn đổi tư thế vừa ra sân
  hasAttackedThisTurn: boolean;
  attacksRemaining: number;
  hasChangedPositionThisTurn: boolean;
  isNegated: boolean;
  cannotAttackTurns: number;
  cannotChangePosition: boolean;
  cannotBeTributed: boolean;
  counters: Record<string, number>; // VD: { duaHau: 2, amVang: 3, soTu: 1, taiSinh: 2 }
  equippedToInstanceId?: string;
  attachedInstanceIds: string[];    // Dùng cho Trang Bị hoặc Chằn Tinh nuốt bài
  modifiers: StatModifier[];
  isToken?: boolean;
  tokenOverride?: { name: string; element: ElementType; alignment: Alignment; atk: number; def: number };
}

// --- GAME STATE & CHAIN ---
export type Phase = 'DRAW' | 'STANDBY' | 'MAIN_1' | 'BATTLE' | 'MAIN_2' | 'END';

export interface ChainLink {
  linkNumber: number;
  playerId: string;
  sourceInstanceId: string;
  cardId: string;
  effectId: string;
  spellSpeed: 1 | 2 | 3;
  targetInstanceIds: string[];
  negated: boolean;
}

export interface PendingPrompt {
  type: 'CHAIN_RESPONSE' | 'SELECT_TARGETS' | 'SELECT_TRIBUTES' | 'DISCARD_TO_HAND_LIMIT' | 'CHOICE';
  waitingPlayerId: string;
  timeoutAt: number;          // Timestamp hết giờ phản ứng
  options: Record<string, unknown>;
}

export interface PlayerState {
  playerId: string;
  displayName: string;
  lp: number;                 // Khởi đầu 8000
  normalSummonsRemaining: number;
  deck: string[];             // Mảng instanceId theo thứ tự từ trên xuống dưới
  extraDeck: string[];
  hand: string[];
  monsterZones: (string | null)[];   // Độ dài cố định 5
  spellTrapZones: (string | null)[]; // Độ dài cố định 5
  fieldZone: string | null;
  graveyard: string[];
  banished: string[];
  lockedMonsterSlots: Record<number, number>; // slotIndex -> lượt hết khóa (Ma Xó, Huyền Trân)
  usedOncePerTurnEffects: string[];           // Reset đầu mỗi lượt
}

export interface GameState {
  matchId: string;
  turnNumber: number;
  activePlayerId: string;
  phase: Phase;
  players: Record<string, PlayerState>;
  playerOrder: [string, string];
  cards: Record<string, CardInstance>;
  chain: ChainLink[];
  pendingPrompt: PendingPrompt | null;
  battleContext: {
    attackerInstanceId: string;
    targetInstanceId: string | null; // null = tấn công trực tiếp vào LP
    replayPending: boolean;
  } | null;
  winnerId: string | null;
  winReason: 'LP_ZERO' | 'DECK_OUT' | 'SURRENDER' | 'DISCONNECT' | null;
  log: DuelLogEntry[];
}

```

---

## 3. LUẬT CHƠI CỐT LÕI & QUY TẮC ENGINE

### 3.1. Bộ Bài & Kiểm Tra Hợp Lệ (`validateDeck`)

* **Chính Bộ (Main Deck):** Từ **40 đến 60 lá** (chỉ gồm `CHARACTER`, `SPELL`, `TRAP`).
* **Huyền Giới (Extra Deck):** Từ **0 đến 15 lá** (chỉ gồm `EXTRA_CHARACTER`).
* **Giới hạn bản sao:** Tối đa **3 lá** cùng `cardId` (tính tổng trên toàn bộ deck); riêng các lá có `maxCopies: 1` (Thần Thoại / Giới Hạn) tối đa **1 lá**.
* Server **bắt buộc** gọi lại `validateDeck()` khi nhận bộ bài từ người chơi trong phòng chờ trước khi cho phép bật trạng thái *Sẵn Sàng*.

### 3.2. Máy Trạng Thái 6 Giai Đoạn (Phases)

1. **`DRAW`:** Người chơi đi lượt hiện tại rút 1 lá. **Ngoại lệ Lượt 1:** Người đi trước không rút bài ở Lượt 1 và bị bỏ qua `BATTLE` ở Lượt 1. Nếu cần rút mà `deck.length === 0` → thua ngay (`DECK_OUT`).
2. **`STANDBY`:** Tự động kích hoạt hiệu ứng đầu lượt (VD: *Mai An Tiêm* đặt ấn Dưa Hấu, *Mộc Tinh* hồi sinh, kiểm tra *Sổ Tử* của *Bắc Đẩu*).
3. **`MAIN_1`:** Cho phép Triệu hồi Thường / Úp Phòng Thủ (1 lần/lượt), Hiến tế (5–6 sao: 1 hiến tế; 7–8 sao: 2 hiến tế; 9–10 sao: 3 hiến tế trừ khi có điều kiện riêng), Đổi tư thế (với bài không vừa ra sân trong lượt), Lật Triệu hồi (Flip Summon), Kích hoạt Phép, Đặt úp Phép/Bẫy, Triệu hồi Đặc biệt / Hợp Bích, Kích hoạt `IGNITION`.
4. **`BATTLE`:** Từng bài ở `FACE_UP_ATK` còn `attacksRemaining > 0` được tuyên bố tấn công 1 bài địch hoặc tấn công trực tiếp (nếu 5 ô Nhân vật địch trống, hoặc bài có hiệu ứng tấn công trực tiếp).
* **Battle Replay:** Nếu trong cửa sổ kích hoạt Bẫy khi tuyên bố tấn công, số lượng Nhân vật trên sân đối thủ thay đổi, cho phép người tấn công chọn lại mục tiêu hoặc hủy đòn đánh.
* **Tính sát thương & Ngũ Hành:**
* Khắc chế ngũ hành: `KIM > MOC > THO > THUY > HOA > KIM` → bài tấn công khắc hệ bài phòng thủ nhận **+200 ATK** tạm thời trong Damage Step.
* Khắc chế chéo `THAN <-> MA`: cả hai bên khi đối đầu trực diện, bên chủ động tấn công nhận **+300 ATK** trong Damage Step.
* **Công vs Công:** Bài ATK thấp hơn bị phá hủy, chênh lệch trừ LP. Bằng ATK → cả hai cùng bị phá hủy (trừ khi ATK = 0 thì không hủy).
* **Công vs Thủ:** Nếu bài Thủ đang úp thì lật ngửa (kích hoạt `ON_FLIP` sau khi tính sát thương nếu có). ATK > DEF → phá bài Thủ (không trừ LP, trừ khi bài Công có **Xuyên Thủ / Piercing** thì trừ `ATK - DEF`). ATK < DEF → không phá bài Thủ, người tấn công bị phản `DEF - ATK` sát thương.




5. **`MAIN_2`:** Tương tự `MAIN_1` (các bài đã tấn công ở Battle Phase không được đổi tư thế sang Thủ).
6. **`END`:** Giải quyết hiệu ứng cuối lượt (hồi sinh *Cô Tấm*, *Hải Thượng Lãn Ông* hồi LP, xóa modifier `END_OF_TURN`, trả bài bị cướp về chủ cũ). Nếu `hand.length > 6` → bật prompt `DISCARD_TO_HAND_LIMIT` yêu cầu bỏ bớt cho còn đúng 6 lá trước khi chuyển lượt.

### 3.3. Hệ Thống Chuỗi Phản Kích (Chain — LIFO Stack)

* Mỗi khi một hành động tạo chuỗi xảy ra (kích hoạt Phép/Bẫy/Hiệu ứng, Triệu hồi, Tuyên bố tấn công), Engine kiểm tra xem đối thủ có bài hợp lệ để phản kích không:
* **Tốc độ 1:** Phép Thường, Trang Bị, Trận Đồ, Vĩnh Cửu, `IGNITION`, Trigger.
* **Tốc độ 2:** Phép Tức Thời (`QUICK_PLAY`), Bẫy Thường/Vĩnh Cửu (phải đã đặt úp từ lượt trước), `QUICK_EFFECT`, `HAND_TRAP`.
* **Tốc độ 3:** Bẫy Phản Kích (`COUNTER`) — chỉ nối được bằng Bẫy Phản Kích khác.


* Quyền ưu tiên chuyền qua lại giữa 2 người chơi cho đến khi cả hai chọn *Bỏ qua (Pass)* hoặc hết thời gian phản ứng (15 giây).
* Khi chuỗi đóng, Engine chạy ngược từ `linkNumber` cao nhất về `1`. Nếu một mắt xích có `negated === true`, bỏ qua bước `resolve` của mắt xích đó.

### 3.4. Hệ Thống Tính Chỉ Số Động & Thư Viện Hiệu Ứng Nguyên Tử

* **Tính chỉ số động (`src/engine/stats.ts`):** Không bao giờ cộng thẳng vào `baseAtk`. Tạo hàm thuần `computeEffectiveStats(state, instanceId)` tổng hợp theo thứ tự:
1. `baseAtk / baseDef` (hoặc `tokenOverride`)
2. Toàn bộ `CONTINUOUS_AURA` từ Trận Đồ (`FIELD_ZONE`) và Nhân vật đang ngửa trên sân (chỉ tính nếu `!source.isNegated`)
3. Hiệu ứng của các lá Trang Bị (`attachedInstanceIds`)
4. Các `modifiers` đang còn hạn trên `CardInstance`
5. Đảm bảo kết quả không bao giờ nhỏ hơn `0`.


* **Thư viện nguyên tử (`src/engine/primitives.ts`):** Viết sẵn các hàm chuẩn để lắp ghép nhanh toàn bộ 143 lá bài mà không trùng lặp code:
`drawCards`, `discardCards`, `destroyCard`, `banishCard`, `bounceToHand`, `shuffleIntoDeck`, `specialSummon`, `searchDeck`, `changePosition`, `inflictDamage`, `healLP`, `addModifier`, `stealControl`, `negateEffect`, `spawnToken`, `addCounter`, `lockMonsterSlot`.

---

## 4. DANH MỤC ĐẦY ĐỦ 143 LÁ BÀI (NẠP ĐỦ 100% VÀO `packages/shared-engine/src/data/`)

### A. 100 Nhân Vật Việt Nam (`characters.ts`)

#### Nhóm I: Tứ Bất Tử & Thượng Thần (`CHAR_001` – `CHAR_012`)

| ID | Tên | Bản Chất | Hệ | Sao | ATK/DEF | Giới Hạn | Tags | Hiệu Ứng (Cần code đầy đủ) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CHAR_001 | Lạc Long Quân | THIEN | THUY | 10 | 3200/2800 | 1 | THAN_THOAI, RONG | Cần 3 hiến tế (hoặc 1 THUY + 1 THAN). Miễn nhiễm Bẫy. Nếu có `CHAR_002` trên sân: 1 lần/lượt gọi 1 Token *Con Rồng* (THUY, 1000/1000). |
| CHAR_002 | Âu Cơ | THIEN | MOC | 9 | 2700/3100 | 1 | THAN_THOAI, TIEN | Không thể bị phá hủy bởi hiệu ứng. 1 lần/lượt: nếu có >=2 bài THIEN trên sân, hồi 800 LP và rút 1 lá. |
| CHAR_003 | Sơn Tinh | THIEN | THO | 9 | 3000/3000 | 3 | TU_BAT_TU | Miễn nhiễm bài THUY. 1 lần/lượt (IGNITION): nhận +500 ATK/DEF vĩnh viễn và vô hiệu hóa 1 Phép đang ngửa địch. Gặp `CHAR_075` nhận +1000 ATK. |
| CHAR_004 | Thánh Gióng | THIEN | KIM | 9 | 3300/2400 | 3 | TU_BAT_TU, ANH_HUNG | Triệu hồi Đặc biệt từ tay nếu LP <= 4000 hoặc hiến tế `CHAR_067`. Xuyên thủ. Nếu tiêu diệt bài địch trong chiến đấu, được đánh thêm 1 lần. |
| CHAR_005 | Chử Đồng Tử | THIEN | THO | 7 | 2300/2600 | 3 | TU_BAT_TU | Miễn nhiễm phá hủy giao tranh lần đầu mỗi lượt. Nếu có `CHAR_006`: cả hai không thể bị nhắm mục tiêu hiệu ứng, đầu Standby rút thêm 1 lá. |
| CHAR_006 | Tiên Dung Công Chúa | THIEN | THUY | 6 | 1900/2400 | 3 | TU_BAT_TU | Khi triệu hồi: tìm `CHAR_005` hoặc `FIELD_003` từ Deck lên tay. Aura: bài THIEN phe mình không thể bị giảm ATK. |
| CHAR_007 | Mẫu Liễu Hạnh | THIEN | THAN | 9 | 2800/2900 | 3 | TU_BAT_TU | QUICK_EFFECT (1 lần/lượt): đổi 1 bài địch sang Thủ, vô hiệu hóa hiệu ứng của nó đến hết lượt và rút 1 lá nếu có bài Phép dưới Âm Phủ. |
| CHAR_008 | Thần Kim Quy | THIEN | KIM | 8 | 2400/3400 | 3 | THAN_THOAI, LINH_THU | Khi triệu hồi: tìm `EQUIP_001` hoặc `EQUIP_002` từ Deck lên tay. Khi ở thế Thủ, toàn bộ Phép/Bẫy phe mình không thể bị phá hủy. |
| CHAR_009 | Ngọc Hoàng Thượng Đế | THIEN | THAN | 10 | 3500/3500 | 1 | THAN_THOAI | Không thể Triệu hồi Đặc biệt từ Âm Phủ. Khi ra sân đối thủ không được nối chuỗi. 1 lần/lượt: trả 1000 LP Phong Ấn 1 lá bất kỳ trên sân địch. |
| CHAR_010 | Thiên Lôi | TRUNG_LAP | HOA | 7 | 2600/1800 | 3 | THAN_THOAI | Khi triệu hồi: phá hủy mọi Nhân vật `AC` có ATK <= 2000 trên sân địch; gây 400 sát thương cho mỗi lá bị phá. |
| CHAR_011 | Nam Tào | THIEN | THAN | 6 | 2100/2300 | 3 | THAN_THOAI | 1 lần/lượt: hồi sinh 1 bài THIEN <= 4 sao từ Âm Phủ (giảm nửa ATK). Nếu có `CHAR_012`: hồi sinh được bài <= 7 sao giữ nguyên ATK. |
| CHAR_012 | Bắc Đẩu | TRUNG_LAP | THAN | 6 | 2300/2100 | 3 | THAN_THOAI | 1 lần/lượt: gắn 1 ấn `soTu` lên 1 Nhân vật ngửa của địch — cuối lượt sau lá đó tự bị đưa xuống Âm Phủ. |

#### Nhóm II: Anh Hùng Dân Tộc & Danh Tướng (`CHAR_013` – `CHAR_030`)

| ID | Tên | Bản Chất | Hệ | Sao | ATK/DEF | Giới Hạn | Tags | Hiệu Ứng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CHAR_013 | Hùng Vương Thứ Nhất | THIEN | THO | 8 | 2700/2700 | 3 | ANH_HUNG | Aura: toàn bộ bài `ANH_HUNG` và `LINH_THU` phe mình +400 ATK/DEF. 1 lần/lượt: Triệu hồi Đặc biệt 1 bài <= 4 sao từ tay. |
| CHAR_014 | An Dương Vương | THIEN | KIM | 7 | 2500/2500 | 3 | ANH_HUNG | Khi gắn `EQUIP_001`: +800 ATK, 1 lần/lượt phá 1 bài địch. Nếu `CHAR_056` ngửa trên sân địch: giảm 500 ATK. |
| CHAR_015 | Trưng Trắc | THIEN | HOA | 7 | 2600/2100 | 3 | ANH_HUNG, DANH_TUONG | Nếu có `CHAR_016`: cả hai +500 ATK và miễn nhiễm Bẫy. Khi tấn công, vô hiệu hóa hiệu ứng bài địch đến hết Damage Step. |
| CHAR_016 | Trưng Nhị | THIEN | HOA | 6 | 2300/2000 | 3 | ANH_HUNG, DANH_TUONG | Triệu hồi Đặc biệt từ tay nếu bạn điều khiển `CHAR_015`. 1 lần/lượt: phá 1 lá Phép/Bẫy úp của địch. |
| CHAR_017 | Bà Triệu | THIEN | KIM | 7 | 2700/2000 | 3 | ANH_HUNG, DANH_TUONG | Khi tấn công bài có ATK cao hơn bản thân: +800 ATK trong Damage Step. Miễn nhiễm giảm ATK. |
| CHAR_018 | Lý Nam Đế | THIEN | HOA | 6 | 2400/2100 | 3 | ANH_HUNG | Khi triệu hồi: chọn loại bài (Nhân vật/Phép/Bẫy), đối thủ phải bỏ 1 lá loại đó trên tay nếu có (nếu không có thì mất 500 LP). |
| CHAR_019 | Triệu Quang Phục | THIEN | THUY | 6 | 2200/2200 | 3 | ANH_HUNG, DANH_TUONG | Nếu có `FIELD_003` trên sân: có thể tấn công trực tiếp (gây nửa sát thương) và không thể bị chọn làm mục tiêu tấn công. |
| CHAR_020 | Ngô Quyền | THIEN | THUY | 8 | 2900/2500 | 3 | ANH_HUNG, DANH_TUONG | Khi triệu hồi: đặt trực tiếp 1 lá `TRAP_001` từ Deck xuống ô Phép/Bẫy ở thế úp. |
| CHAR_021 | Đinh Bộ Lĩnh | THIEN | THO | 7 | 2600/2300 | 3 | ANH_HUNG | Aura: +300 ATK cho mỗi Nhân vật phe mình đang trên sân. Khi tiêu diệt bài địch trong chiến đấu, rút 1 lá. |
| CHAR_022 | Lê Hoàn | THIEN | HOA | 7 | 2700/2200 | 3 | ANH_HUNG, DANH_TUONG | 1 lần/lượt: hiến tế 1 Nhân vật phe mình để phá tối đa 2 Phép/Bẫy địch và gây 600 sát thương trực tiếp. |
| CHAR_023 | Lý Thường Kiệt | THIEN | KIM | 8 | 2800/2600 | 3 | ANH_HUNG, DANH_TUONG | Nếu đối thủ có nhiều hơn >= 2 Nhân vật, có thể Triệu hồi Đặc biệt từ tay. QUICK_EFFECT (1 lần/lượt): vô hiệu hóa 1 hiệu ứng Nhân vật địch đang kích hoạt. |
| CHAR_024 | Trần Hưng Đạo | THIEN | KIM | 9 | 3100/2900 | 3 | ANH_HUNG, DANH_TUONG | Aura: `DANH_TUONG` phe mình +500 ATK và không thể bị cướp kiểm soát. 1 lần/lượt (khi bị tấn công): hủy đòn tấn công và phản 1000 sát thương. |
| CHAR_025 | Phạm Ngũ Lão | THIEN | HOA | 6 | 2450/1900 | 3 | DANH_TUONG | Nếu có `CHAR_024` trên sân: được tấn công toàn bộ Nhân vật trên sân địch mỗi con 1 lần. |
| CHAR_026 | Trần Quốc Toản | THIEN | HOA | 4 | 1800/1200 | 3 | DANH_TUONG | Khi bị phá hủy: tìm 1 `DANH_TUONG` bất kỳ từ Deck lên tay (nếu <= 6 sao có thể Triệu hồi Đặc biệt ngay). |
| CHAR_027 | Yết Kiêu | THIEN | THUY | 4 | 1600/1500 | 3 | DANH_TUONG | 1 lần/lượt: chọn 1 bài địch hệ THUY hoặc ATK >= 2000 → giảm 800 ATK và vô hiệu hóa hiệu ứng đến hết lượt. |
| CHAR_028 | Dã Tượng | THIEN | THO | 4 | 1500/2100 | 3 | DANH_TUONG | Khi đối thủ tấn công Nhân vật khác phe mình: có thể chuyển mục tiêu tấn công sang `CHAR_028` và nhận +400 DEF đến hết lượt. |
| CHAR_029 | Lê Lợi | THIEN | KIM | 8 | 2800/2600 | 3 | ANH_HUNG | Khi gắn `EQUIP_002`: +1000 ATK, miễn nhiễm hiệu ứng địch, bài địch bị tiêu diệt trong giao tranh sẽ bị Phong Ấn thay vì xuống Âm Phủ. |
| CHAR_030 | Quang Trung | THIEN | HOA | 9 | 3200/2400 | 3 | ANH_HUNG, DANH_TUONG | Trong lượt vừa triệu hồi: toàn bộ bài phe mình +600 ATK và đối thủ không được kích hoạt Bẫy suốt Battle Phase. |

#### Nhóm III: Mưu Sĩ, Danh Nhân & Kỳ Tài (`CHAR_031` – `CHAR_042`)

| ID | Tên | Bản Chất | Hệ | Sao | ATK/DEF | Giới Hạn | Tags | Hiệu Ứng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CHAR_031 | Nguyễn Trãi | THIEN | MOC | 6 | 1800/2600 | 3 | MUU_SI | 1 lần/lượt: chọn 1 bài `AC`/`TRUNG_LAP` địch có ATK <= 2000 → đổi Bản Chất thành `THIEN` và cướp kiểm soát đến hết lượt. |
| CHAR_032 | Nguyễn Bỉnh Khiêm | TRUNG_LAP | THAN | 6 | 1700/2500 | 3 | MUU_SI | 1 lần/lượt: xem 3 lá trên cùng Deck mình, chọn 1 lá lên tay và đặt 2 lá còn lại về đáy Deck. |
| CHAR_033 | Trạng Quỳnh | TRUNG_LAP | MOC | 4 | 1400/1600 | 3 | DAN_GIAN | 1 lần/lượt khi bị nhắm làm mục tiêu tấn công: chuyển đòn đánh sang 1 bài khác của địch (hoặc hủy đòn đánh nếu địch chỉ có 1 bài). |
| CHAR_034 | Trạng Lường | THIEN | THO | 4 | 1300/1900 | 3 | MUU_SI | Khi triệu hồi: rút 1 lá; nếu đó là Phép, công khai để rút thêm 1 lá nữa. |
| CHAR_035 | Chu Văn An | THIEN | MOC | 5 | 1600/2300 | 3 | MUU_SI | 1 lần/lượt: bỏ 1 lá trên tay để phá hủy 1 Nhân vật `AC` trên sân địch và vô hiệu hóa hiệu ứng của nó. |
| CHAR_036 | Hải Thượng Lãn Ông | THIEN | MOC | 5 | 1400/2400 | 3 | MUU_SI | End Phase: hồi 1000 LP. Có thể tự hiến tế (IGNITION) để hồi sinh 1 Nhân vật phe mình từ Âm Phủ. |
| CHAR_037 | Cao Lỗ | THIEN | KIM | 4 | 1700/1800 | 3 | MUU_SI | Khi xuống Âm Phủ: tìm `EQUIP_001` hoặc 1 lá Phép Trang Bị bất kỳ từ Deck lên tay. |
| CHAR_038 | Thiền Sư Từ Đạo Hạnh | THIEN | THAN | 6 | 2100/2200 | 3 | TU_SI | Khi bị phá hủy: đầu Standby lượt kế tiếp Triệu hồi Đặc biệt 1 Nhân vật <= 5 sao từ Deck (vô hiệu hóa hiệu ứng). |
| CHAR_039 | Nguyễn Minh Không | THIEN | KIM | 7 | 2400/2800 | 3 | TU_SI | Miễn nhiễm bài hệ `MA`. 1 lần/lượt: vô hiệu hóa hiệu ứng của tất cả bài `AC` đang ngửa trên sân đến hết lượt. |
| CHAR_040 | Bùi Thị Xuân | THIEN | HOA | 6 | 2400/2000 | 3 | DANH_TUONG | Aura: +300 ATK cho mỗi `LINH_THU` trên sân hoặc Âm Phủ phe mình. Khi tấn công, bài địch không kích hoạt được `ON_FLIP`. |
| CHAR_041 | Công Chúa Huyền Trân | THIEN | THUY | 4 | 1200/2000 | 3 | DAN_GIAN | Khi triệu hồi: mỗi bên rút 1 lá; khóa 1 ô Nhân vật trống của đối thủ trong 2 lượt. |
| CHAR_042 | Hồ Xuân Hương | TRUNG_LAP | HOA | 4 | 1500/1700 | 3 | DAN_GIAN | 1 lần/lượt: giảm vĩnh viễn 600 ATK/DEF của tất cả Nhân vật `AC` đang ngửa trên sân địch. |

#### Nhóm IV: Cổ Tích & Dân Gian Thiện Lương (`CHAR_043` – `CHAR_060`)

| ID | Tên | Bản Chất | Hệ | Sao | ATK/DEF | Giới Hạn | Tags | Hiệu Ứng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CHAR_043 | Thạch Sanh | THIEN | THO | 6 | 2500/2200 | 3 | CO_TICH | Đối đầu `YEU_MA`: +800 ATK trong Damage Step. Khi gắn `EQUIP_004`: 1 lần/lượt khóa tấn công 1 bài địch. |
| CHAR_044 | Cô Tấm | THIEN | MOC | 4 | 1400/1600 | 3 | CO_TICH | Khi bị phá hủy: cuối lượt tự tái sinh từ Âm Phủ (tối đa 3 lần/trận), mỗi lần cộng thêm +500 ATK vĩnh viễn. |
| CHAR_045 | Sọ Dừa | THIEN | THO | 3 | 800/1800 | 3 | CO_TICH | Nếu tồn tại qua 1 lượt: 1 lần/trận (IGNITION) hóa thân chuyển thành Công với ATK gốc 2400 và miễn nhiễm Bẫy đến hết lượt. |
| CHAR_046 | Mai An Tiêm | THIEN | MOC | 4 | 1500/1700 | 3 | CO_TICH | Standby Phase: đặt 1 ấn `duaHau`. IGNITION: gỡ 2 ấn để rút 2 lá và hồi 500 LP. |
| CHAR_047 | Lang Liêu | THIEN | THO | 4 | 1300/1800 | 3 | CO_TICH | Khi triệu hồi: tăng +500 DEF cho 1 đồng minh và +500 ATK cho 1 đồng minh vĩnh viễn. |
| CHAR_048 | Chú Cuội | TRUNG_LAP | MOC | 3 | 1100/1500 | 3 | CO_TICH | 1 lần/lượt khi bị tấn công: hủy đòn tấn công và chuyển bài tấn công sang thế Thủ. |
| CHAR_049 | Chị Hằng | THIEN | THUY | 5 | 1700/2200 | 3 | CO_TICH | Nếu có `CHAR_048`: bảo vệ Phép/Bẫy phe mình. 1 lần/lượt: đẩy 1 lá trên sân địch về tay chủ nhân. |
| CHAR_050 | Thằng Bờm | TRUNG_LAP | THO | 2 | 500/1400 | 3 | DAN_GIAN | Khi bị tấn công: đối thủ phải bỏ 1 lá trên tay, nếu không có bài trên tay thì hủy đòn tấn công và bạn rút 1 lá. |
| CHAR_051 | Ông Bụt | THIEN | THAN | 5 | 1000/2800 | 3 | CO_TICH, HAND_TRAP | **HAND_TRAP:** Khi 1 Nhân vật `THIEN` phe mình sắp bị phá hủy, bỏ `CHAR_051` từ tay xuống Âm Phủ để cứu lá đó và tăng +600 ATK cho nó. |
| CHAR_052 | Anh Khoai | THIEN | MOC | 4 | 1600/1500 | 3 | CO_TICH | 1 lần/lượt: khóa 1 Nhân vật địch không được tấn công và không được dùng làm hiến tế trong 1 lượt. |
| CHAR_053 | Người Em (Cây Khế) | THIEN | MOC | 3 | 1000/1400 | 3 | CO_TICH | Khi triệu hồi: tìm `CHAR_071` từ Deck lên tay. Mỗi lần bạn rút bài ngoài Draw Phase, hồi 400 LP. |
| CHAR_054 | Chàng Trương Chi | TRUNG_LAP | THUY | 3 | 900/1600 | 3 | CO_TICH | Khi xuống Âm Phủ: toàn bộ Nhân vật ngửa trên sân địch mất 700 ATK vĩnh viễn. |
| CHAR_055 | Mỵ Châu | TRUNG_LAP | THUY | 3 | 800/1200 | 3 | CO_TICH | Khi rời sân: Triệu hồi Đặc biệt 1 bài `ANH_HUNG` <= 6 sao từ Deck (nhưng bạn phải bỏ ngẫu nhiên 1 lá trên tay). |
| CHAR_056 | Trọng Thủy | AC | THUY | 4 | 1600/1400 | 3 | PHAN_BOI | Khi triệu hồi: phá hủy 1 lá Trang Bị trên sân địch và gây 800 sát thương trực tiếp (hoặc cướp sang gắn cho bài mình). |
| CHAR_057 | Lục Vân Tiên | THIEN | KIM | 5 | 2200/1800 | 3 | VAN_HOC | Không thể bị giảm ATK. Nếu trên sân có bài `AC`, có thể Triệu hồi Đặc biệt từ tay không cần hiến tế. |
| CHAR_058 | Kiều Nguyệt Nga | THIEN | THUY | 3 | 900/1800 | 3 | VAN_HOC | Nếu có `CHAR_057`: cả hai +500 DEF và `CHAR_057` miễn nhiễm phá hủy lần đầu mỗi lượt. |
| CHAR_059 | Thúy Kiều | THIEN | THUY | 4 | 1200/1700 | 3 | VAN_HOC | QUICK_EFFECT (1 lần/lượt): trả 500 LP vô hiệu hóa 1 lá Bẫy đang kích hoạt. Nếu có `CHAR_060`: đầu lượt rút thêm 1 lá. |
| CHAR_060 | Từ Hải | TRUNG_LAP | HOA | 7 | 2850/2100 | 3 | VAN_HOC | Miễn nhiễm bài Bẫy. Lần đầu mỗi lượt bị phá hủy trong giao tranh: giữ nguyên trên sân ở thế Công và giảm sát thương nhận vào về 0. |

#### Nhóm V: Văn Học, Hài Hước & Linh Thú (`CHAR_061` – `CHAR_074`)

| ID | Tên | Bản Chất | Hệ | Sao | ATK/DEF | Giới Hạn | Tags | Hiệu Ứng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CHAR_061 | Chí Phèo | TRUNG_LAP | HOA | 4 | 1950/800 | 3 | VAN_HOC | Khi tấn công: tự mất 300 LP. Khi bị phá hủy: địch mất 800 LP. Nếu có `CHAR_062`: không mất LP và nhận +400 ATK. |
| CHAR_062 | Thị Nở | TRUNG_LAP | THO | 2 | 600/1300 | 3 | VAN_HOC | 1 lần/lượt: chọn 1 đồng minh xóa mọi giảm ATK, hồi 600 LP; nếu là `CHAR_061`, tăng thêm +300 DEF. |
| CHAR_063 | Lão Hạc | THIEN | THO | 3 | 700/1500 | 3 | VAN_HOC | Khi triệu hồi: Triệu hồi Đặc biệt `CHAR_064` từ tay hoặc Deck. Khi `CHAR_063` rời sân: `CHAR_064` nhận +1000 ATK vĩnh viễn. |
| CHAR_064 | Cậu Vàng | THIEN | THO | 2 | 1100/900 | 3 | VAN_HOC, LINH_THU | **HAND_TRAP:** Khi địch tấn công trực tiếp, Triệu hồi Đặc biệt `CHAR_064` từ tay ở thế Thủ và chuyển mục tiêu tấn công vào nó. |
| CHAR_065 | Chị Dậu | THIEN | HOA | 4 | 1400/1600 | 3 | VAN_HOC | Nếu LP bạn thấp hơn địch >= 2000: nhận +1400 ATK và khi triệu hồi phá ngay 1 bài `AC` trên sân địch. |
| CHAR_066 | Xuân Tóc Đỏ | TRUNG_LAP | KIM | 3 | 1200/1200 | 3 | VAN_HOC | 1 lần/lượt tung xu: Ngửa → rút 2 lá; Sấp → đối thủ rút 1 lá và chuyển `CHAR_066` sang thế Thủ. |
| CHAR_067 | Ngựa Sắt Phù Đổng | THIEN | KIM | 4 | 1850/1500 | 3 | LINH_THU | Khi triệu hồi: gây 400 sát thương. Có thể tính là 2 vật hiến tế khi triệu hồi `CHAR_004` hoặc bài hệ `KIM`. |
| CHAR_068 | Voi Chín Ngà | TRUNG_LAP | THO | 4 | 1700/1900 | 3 | LINH_THU | Xuyên thủ (Piercing). Có thể tính là 2 vật hiến tế khi triệu hồi `CHAR_003` hoặc bài hệ `THO`. |
| CHAR_069 | Gà Chín Cựa | TRUNG_LAP | HOA | 3 | 1500/1000 | 3 | LINH_THU | Khi triệu hồi: lật ngửa toàn bộ bài đang úp trên sân địch (không kích hoạt `ON_FLIP`). |
| CHAR_070 | Ngựa Chín Hồng Mao | TRUNG_LAP | MOC | 4 | 1800/1300 | 3 | LINH_THU | Nếu đối thủ chỉ có bài ở thế Thủ, có thể tấn công trực tiếp. Khi bị hiến tế, rút 1 lá. |
| CHAR_071 | Chim Ăn Khế | TRUNG_LAP | KIM | 5 | 2000/1700 | 3 | LINH_THU, CO_TICH | Khi triệu hồi: rút 2 lá rồi bỏ 1 lá xuống Âm Phủ (nếu có `CHAR_053` trên sân thì không cần bỏ). |
| CHAR_072 | Cóc Kiện Trời | TRUNG_LAP | THUY | 1 | 300/500 | 3 | LINH_THU | IGNITION: tự hiến tế để kích hoạt ngay 1 `FIELD_002` từ Deck, hoặc tăng +500 ATK cho bài hệ `THUY` đến hết lượt sau. |
| CHAR_073 | Cá Chép Hóa Rồng | THIEN | THUY | 3 | 1000/1200 | 3 | LINH_THU | Nếu đã tồn tại qua 1 lượt hoặc đang gắn Trang Bị: tự hiến tế để Triệu hồi Đặc biệt `EXTRA_001` từ Extra Deck (hoặc bài `THUY` >= 7 sao từ tay). |
| CHAR_074 | Trâu Vàng (Kim Ngưu) | THIEN | KIM | 6 | 2300/2500 | 3 | LINH_THU | Khi triệu hồi: phá hủy 1 Trận Đồ hoặc Phép Vĩnh Cửu trên sân. Miễn nhiễm phá hủy bởi bài hệ `MA`. |

#### Nhóm VI: Yêu Ma, Quái Vật Thần Thoại & Tà Thần (`CHAR_075` – `CHAR_090`)

| ID | Tên | Bản Chất | Hệ | Sao | ATK/DEF | Giới Hạn | Tags | Hiệu Ứng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CHAR_075 | Thủy Tinh | AC | THUY | 9 | 3000/2600 | 3 | YEU_MA, TA_THAN | Khi triệu hồi: đẩy toàn bộ Phép/Bẫy địch về tay. 1 lần/lượt: phá 1 Nhân vật địch có DEF < ATK của `CHAR_075`. |
| CHAR_076 | Ngư Tinh | AC | THUY | 7 | 2650/2100 | 3 | YEU_MA | Khi tiêu diệt bài địch trong chiến đấu: buộc đối thủ bỏ ngẫu nhiên 1 lá trên tay xuống Âm Phủ. |
| CHAR_077 | Hồ Tinh (Cáo 9 Đuôi) | AC | MA | 8 | 2750/2400 | 3 | YEU_MA, TA_THAN | 1 lần/lượt: chọn 1 Nhân vật địch ATK <= 2400 → cướp quyền kiểm soát đến hết lượt. |
| CHAR_078 | Mộc Tinh (Xương Cuồng) | AC | MOC | 8 | 2600/2900 | 3 | YEU_MA, TA_THAN | Standby Phase nếu nằm ở Âm Phủ: Phong Ấn 2 bài hệ `MOC`/`MA` khác dưới Âm Phủ để tự Triệu hồi Đặc biệt lại sân. |
| CHAR_079 | Chằn Tinh | AC | MA | 7 | 2700/1900 | 3 | YEU_MA | Khi triệu hồi: chọn 1 bài <= 4 sao của địch gắn vào `CHAR_079` như trang bị (+500 ATK). |
| CHAR_080 | Đại Bàng Tinh | AC | HOA | 6 | 2400/1700 | 3 | YEU_MA | Khi triệu hồi: tạm Phong Ấn 1 Nhân vật địch; trả lại sân địch khi `CHAR_080` rời sân. |
| CHAR_081 | Ma Da | AC | THUY | 4 | 1500/1600 | 3 | YEU_MA | Khi bị phá hủy trong chiến đấu: phá hủy luôn Nhân vật vừa tiêu diệt nó. |
| CHAR_082 | Ma Trơi | AC | HOA | 2 | 700/1000 | 3 | YEU_MA | `ON_FLIP` / Khi bị tấn công lúc úp: hủy đòn tấn công và giảm 500 ATK bài tấn công vĩnh viễn. |
| CHAR_083 | Ma Xó | AC | MA | 3 | 1100/1400 | 3 | YEU_MA | Khi xuống Âm Phủ: khóa 1 ô Nhân vật trống của đối thủ trong 2 lượt. |
| CHAR_084 | Quỷ Nhập Tràng | AC | MA | 5 | 2100/1200 | 3 | YEU_MA | Khi bị phá hủy bởi hiệu ứng (không phải giao tranh): cuối lượt tự hồi sinh từ Âm Phủ với +300 ATK. |
| CHAR_085 | Ông Ba Bị | AC | MA | 5 | 2000/2100 | 3 | YEU_MA | Aura: mọi Nhân vật <= 3 sao của địch không thể tấn công và bị vô hiệu hóa hiệu ứng. |
| CHAR_086 | Ma Lai | AC | MA | 4 | 1750/1100 | 3 | YEU_MA | Khi gây sát thương chiến đấu cho LP đối thủ: hồi lại đúng lượng LP đó cho bạn. |
| CHAR_087 | Thần Trùng | AC | MA | 8 | 2800/2300 | 3 | YEU_MA, TA_THAN | Aura: mỗi khi Nhân vật địch xuống Âm Phủ, địch phải gửi thêm 1 lá trên cùng Deck xuống Âm Phủ và mất 500 LP. |
| CHAR_088 | Ma Bóng Đè | AC | MA | 4 | 1300/1900 | 3 | YEU_MA | Khi triệu hồi: chọn 1 bài địch → khóa tấn công, đổi tư thế và hiến tế miễn là `CHAR_088` còn ngửa trên sân. |
| CHAR_089 | Rắn Hổ Mây Khổng Lồ | AC | MOC | 6 | 2450/1800 | 3 | YEU_MA | Nhân vật giao chiến với `CHAR_089` mà còn sống sẽ mất 600 ATK mỗi Standby (tự phá hủy khi ATK về 0). |
| CHAR_090 | Tướng Giặc Ân | AC | KIM | 8 | 2900/2400 | 3 | AC_NHAN | 1 lần/lượt: gọi 1 Token *Quân Giặc* (KIM, 1000/1000). Nếu bị `CHAR_004` tấn công: giảm ngay 1000 ATK. |

#### Nhóm VII: Ác Nhân Dân Gian, Tham Quan & Phản Bội (`CHAR_091` – `CHAR_100`)

| ID | Tên | Bản Chất | Hệ | Sao | ATK/DEF | Giới Hạn | Tags | Hiệu Ứng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CHAR_091 | Lý Thông | AC | MA | 4 | 1500/1400 | 3 | AC_NHAN, CO_TICH | 1 lần/lượt: hiến tế 1 Nhân vật khác phe mình → cộng toàn bộ ATK gốc của nó cho `CHAR_091` đến hết lượt và rút 1 lá. |
| CHAR_092 | Mẹ Cám | AC | MA | 4 | 1300/1600 | 3 | AC_NHAN, CO_TICH | Khi triệu hồi: buộc đối thủ xáo 1 lá ngẫu nhiên trên tay về Deck. Aura: bài `THIEN` <= 4 sao giảm 400 ATK. |
| CHAR_093 | Cám | AC | THO | 3 | 1100/1200 | 3 | AC_NHAN, CO_TICH | Nếu có `CHAR_092`: vô hiệu hóa tái sinh của `CHAR_044`. Khi bị phá hủy: tìm `CHAR_092` từ Deck lên tay. |
| CHAR_094 | Bá Kiến | AC | KIM | 5 | 1600/2200 | 3 | AC_NHAN, VAN_HOC | Aura: mỗi khi địch triệu hồi bài, địch mất 300 LP. Tăng +500 ATK cho bài `AC` và `CHAR_061` phe mình. |
| CHAR_095 | Lý Cường | AC | HOA | 4 | 1750/1200 | 3 | AC_NHAN, VAN_HOC | Nếu có `CHAR_094`: Triệu hồi Đặc biệt từ tay và phá ngay 1 lá Phép/Bẫy của địch. |
| CHAR_096 | Người Anh Tham Lam | AC | KIM | 3 | 1200/1000 | 3 | AC_NHAN, CO_TICH | Khi triệu hồi: rút 3 lá! Cuối lượt này bắt buộc bỏ 2 lá trên tay và mất 1000 LP. |
| CHAR_097 | Phú Ông | AC | THO | 4 | 1400/1800 | 3 | AC_NHAN, DAN_GIAN | Aura (khi ở thế Thủ): mỗi khi địch kích hoạt Phép, địch mất 500 LP. |
| CHAR_098 | Mã Giám Sinh | AC | MA | 4 | 1650/1300 | 3 | AC_NHAN, VAN_HOC | Khi triệu hồi: cướp 1 Nhân vật `THIEN` <= 3 sao đang ngửa của địch đến hết lượt (không được đánh trực tiếp). |
| CHAR_099 | Tú Bà | AC | MA | 4 | 1300/1700 | 3 | AC_NHAN, VAN_HOC | Aura: mọi bài bị cướp kiểm soát bởi phe mình nhận +400 ATK và miễn nhiễm Bẫy địch. |
| CHAR_100 | Sở Khanh | AC | THUY | 3 | 1400/900 | 3 | AC_NHAN, VAN_HOC | Khi bị tấn công: tự trả bản thân về tay để hủy đòn tấn công, nhưng giảm 500 ATK của 1 đồng minh khác. |

### B. 3 Lá Huyền Giới / Hợp Bích (`extraDeck.ts`)

| ID | Tên | Bản Chất | Hệ | Sao | ATK/DEF | Vật Liệu Hợp Bích (dùng `SPELL_002`) | Hiệu Ứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EXTRA_001 | Rồng Vàng Thăng Long | THIEN | THUY | 9 | 3000/2600 | `CHAR_073` + 1 bài `THUY` hoặc `THAN` | Khi triệu hồi: phá 1 lá bất kỳ trên sân địch. Miễn nhiễm hiệu ứng Phép địch. |
| EXTRA_002 | Hợp Thể Lạc Hồng | THIEN | THAN | 10 | 3800/3500 | `CHAR_001` + `CHAR_002` | Không thể bị chọn mục tiêu bởi hiệu ứng địch. 1 lần/lượt: hồi 1000 LP, rút 1 lá và vô hiệu hóa 1 lá bài địch đang kích hoạt. |
| EXTRA_003 | Tứ Đại Yêu Thần | AC | MA | 10 | 3600/3000 | 2 bài `YEU_MA` >= 7 sao | Khi triệu hồi: gây 1000 sát thương và phá hủy toàn bộ bài <= 4 sao trên sân địch. Xuyên thủ. |

### C. 40 Lá Phép, Trang Bị, Bẫy & Trận Đồ (`spells.ts` & `traps.ts`)

* **Phép Thường / Tức Thời / Vĩnh Cửu (`SPELL_001` – `SPELL_014`):**
* `SPELL_001` **Hịch Tướng Sĩ** (NORMAL): +600 ATK toàn bộ bài `THIEN`/`ANH_HUNG` hết lượt; có `CHAR_024` rút 1 lá.
* `SPELL_002` **Hợp Bích Huyền Tích** (NORMAL): Đưa nguyên liệu từ tay/sân xuống Âm Phủ để Triệu hồi Hợp Bích 1 lá từ Extra Deck.
* `SPELL_003` **Chiêu Hồn Từ Âm Phủ** (NORMAL, `maxCopies: 1`): Hồi sinh 1 Nhân vật <= 8 sao từ Âm Phủ bất kỳ lên sân mình.
* `SPELL_004` **Bão Lốc Biển Đông** (NORMAL, `maxCopies: 1`): Phá hủy toàn bộ Phép/Bẫy trên sân hai bên.
* `SPELL_005` **Sét Đánh Thiên Lôi** (NORMAL): Bỏ 1 lá trên tay để phá hủy mọi Nhân vật đang ở `FACE_UP_ATK` của địch.
* `SPELL_006` **Mâm Ngũ Quả** (NORMAL): Rút 2 lá, sau đó chọn 1 lá trên tay trả về đáy Deck.
* `SPELL_007` **Chén Rượu Thề** (NORMAL): Chọn 1 bài mình và 1 bài địch → cả hai +500 ATK đến hết lượt sau.
* `SPELL_008` **Phép Thanh Tẩy** (NORMAL): Phá hủy 1 Nhân vật `AC` trên sân và hồi 500 LP.
* `SPELL_009` **Trống Đồng Đông Sơn** (CONTINUOUS): Mỗi lần Triệu hồi Thường bài `THIEN` đặt 1 ấn `amVang`; gỡ 3 ấn tìm 1 bài `ANH_HUNG`/`TU_BAT_TU` lên tay.
* `SPELL_010` **Cờ Lau Tập Trận** (QUICK_PLAY): Triệu hồi Đặc biệt 2 Token *Cờ Lau* (THO, 0/1000) ở `FACE_UP_DEF`.
* `SPELL_011` **Thần Tốc Hành Quân** (QUICK_PLAY): 1 bài phe mình nhận thêm +1 lượt tấn công trong Battle Phase này.
* `SPELL_012` **Khắc Nhập Khắc Xuất** (QUICK_PLAY): Đổi tư thế chiến đấu 1 bài bất kỳ trên sân và vô hiệu hóa hiệu ứng của nó hết lượt.
* `SPELL_013` **Đốt Trại Địch** (NORMAL): Gây 800 sát thương và phá 1 lá Phép/Bẫy úp của địch.
* `SPELL_014` **Bát Cháo Giải Độc** (QUICK_PLAY): Hồi 1200 LP và xóa toàn bộ hiệu ứng giảm ATK/khóa của 1 bài phe mình.


* **Phép Trang Bị (`EQUIP_001` – `EQUIP_008`):**
* `EQUIP_001` **Nỏ Thần An Dương Vương**: Gắn bài `THIEN`/`TRUNG_LAP` → +700 ATK (gắn `CHAR_014` thành +1000 ATK).
* `EQUIP_002` **Gươm Thuận Thiên**: +800 ATK, bảo vệ bài mang gươm khỏi phá hủy bằng hiệu ứng 1 lần/lượt.
* `EQUIP_003` **Roi Sắt Phù Đổng**: +600 ATK; tiêu diệt bài địch gây thêm 500 sát thương; khi bị phá hủy, bài mang roi nhận +400 ATK vĩnh viễn.
* `EQUIP_004` **Đàn Thần Thạch Sanh**: +300 DEF; 1 lần/lượt chọn 1 bài địch giảm 700 ATK và khóa tấn công 1 lượt.
* `EQUIP_005` **Niêu Cơm Thạch Sanh**: End Phase hồi 500 LP; nếu tay <= 2 lá, rút thêm 1 lá.
* `EQUIP_006` **Quạt Mo Thằng Bờm**: Gắn bài <= 4 sao → +1000 DEF; khi bị tấn công phản 600 sát thương.
* `EQUIP_007` **Áo Tàng Hình**: Bài được gắn không thể bị chọn mục tiêu tấn công/hiệu ứng trong 2 lượt, sau đó tự hủy.
* `EQUIP_008` **Hồ Lô Hút Yêu**: Gắn bài `THIEN` → khi giao chiến với bài `AC`, nhân đôi ATK gốc trong Damage Step.


* **Bài Bẫy (`TRAP_001` – `TRAP_012`):**
* `TRAP_001` **Trận Cọc Bạch Đằng** (NORMAL): Khi địch tuyên bố tấn công → phá toàn bộ bài `FACE_UP_ATK` của địch có ATK >= 1500.
* `TRAP_002` **Hầm Chông Rừng Sâu** (NORMAL): Khi địch triệu hồi bài ATK >= 1500 → phá hủy ngay lá đó.
* `TRAP_003` **Bùa Trấn Yểm** (CONTINUOUS): Khóa tấn công, khóa đổi tư thế và vô hiệu hóa hiệu ứng của 1 bài địch.
* `TRAP_004` **Vườn Không Nhà Trống** (NORMAL): Khi địch tấn công trực tiếp → hủy đòn và kết thúc ngay Battle Phase của địch.
* `TRAP_005` **Phản Gián Kế** (COUNTER, Tốc Độ 3): Trả 1000 LP để vô hiệu hóa và phá hủy 1 Phép/Bẫy/lần Triệu hồi của địch.
* `TRAP_006` **Lời Nguyền Mỵ Châu** (NORMAL): Khi bài mình bị phá hủy giao tranh → địch phải bỏ ngẫu nhiên 1 lá Phép (hoặc 1 lá bất kỳ) trên tay.
* `TRAP_007` **Lưới Thiên La Địa Võng** (NORMAL): Khi địch Triệu hồi Đặc biệt → chuyển bài đó sang `FACE_DOWN_DEF` và khóa đổi tư thế 1 lượt.
* `TRAP_008` **Gậy Ông Đập Lưng Ông** (COUNTER, Tốc Độ 3): Khi địch kích hoạt hiệu ứng gây sát thương LP → vô hiệu hóa và phản ngược sát thương đó về địch.
* `TRAP_009` **Tức Nước Vỡ Bờ** (NORMAL): Khi nhận >= 1500 sát thương 1 đòn → Triệu hồi Đặc biệt 1 bài <= 6 sao từ tay/Âm Phủ (+500 ATK).
* `TRAP_010` **Bóng Đêm Yêu Giới** (CONTINUOUS): 1 lần/lượt nếu có bài `AC` trên sân mình, hủy đòn tấn công đầu tiên của địch.
* `TRAP_011` **Cầu Nại Hà** (NORMAL): Khi bài địch xuống Âm Phủ → Phong Ấn nó và gây 500 sát thương.
* `TRAP_012` **Mưu Hèn Kế Bẩn** (NORMAL): Trả 500 LP để lấy 1 lá Phép từ Âm Phủ địch lên tay mình.


* **Bài Trận Đồ / Địa Hình (`FIELD_001` – `FIELD_006`):**
* `FIELD_001` **Núi Tản Viên**: `THO`/`MOC` +500 ATK/DEF; `THUY` -300 ATK.
* `FIELD_002` **Biển Đông Dậy Sóng**: `THUY` +500 ATK; 1 lần/lượt đẩy 1 bài úp của địch về tay.
* `FIELD_003` **Đầm Dạ Trạch**: Bài <= 4 sao và `CHAR_019` miễn nhiễm mục tiêu Phép địch, +400 ATK/DEF.
* `FIELD_004` **Kinh Thành Thăng Long**: `ANH_HUNG`/`THIEN` +400 ATK/DEF; giảm 1 hiến tế cho bài `ANH_HUNG` 5–6 sao.
* `FIELD_005` **Rừng Thiêng Nước Độc**: `AC`/`MA` +500 ATK; End Phase ai không có bài `AC` mất 300 LP.
* `FIELD_006` **Âm Tào Địa Phủ**: Mỗi khi có bài xuống Âm Phủ, chủ lá bài mất 200 LP; bài `YEU_MA` nhận +300 ATK.



### D. 4 Bộ Bài Mẫu Khởi Đầu (`starterDecks.ts`)

Xây dựng sẵn 4 bộ bài đúng 40 lá (+ Extra Deck phù hợp) để người chơi mới vào bấm chơi ngay hoặc bấm **"Nhân bản để chỉnh sửa"**:

1. **Hào Khí Đông A** (Chủ lực: Trần Hưng Đạo, Quang Trung, Ngô Quyền, Lý Thường Kiệt, Lê Lợi, Danh Tướng + *Kinh Thành Thăng Long* + *Trận Cọc Bạch Đằng*).
2. **Tản Viên & Lạc Hồng** (Chủ lực: Lạc Long Quân, Âu Cơ, Sơn Tinh, Thánh Gióng, Tứ Bất Tử, Linh Thú + *Hợp Thể Lạc Hồng* + *Rồng Vàng Thăng Long*).
3. **Bách Quỷ Dạ Hành** (Chủ lực: Thủy Tinh, Hồ Tinh, Mộc Tinh, Thần Trùng, Yêu Ma, Bá Kiến + *Tứ Đại Yêu Thần* + *Rừng Thiêng Nước Độc*).
4. **Cổ Tích & Văn Học Biến Hóa** (Chủ lực: Thạch Sanh, Cô Tấm, Chí Phèo–Thị Nở, Lão Hạc–Cậu Vàng, Lục Vân Tiên, Trạng Quỳnh, Ông Bụt Hand Trap).

---

## 5. KIẾN TRÚC PHÒNG PvP ONLINE & CHỐNG GIAN LẬN (`apps/server`)

### 5.1. Vòng Đời Phòng Chơi (Room Lifecycle)

1. **Tạo phòng (`room:create`):** Người chơi nhập tên hiển thị → Server sinh mã phòng **6 ký tự chữ in hoa/số dễ đọc** (tránh `0/O`, `1/I`) và một `sessionToken` lưu vào `sessionStorage` client để hỗ trợ tự kết nối lại khi F5.
2. **Mời bạn:** UI hiển thị mã phòng + nút **"Copy Link Mời"** dạng `https://<domain>/room/A7K9P2`. Bạn bè mở link → nhập tên → tự động vào phòng (`room:join`).
3. **Chọn Bộ Bài & Sẵn Sàng (`room:select_deck`, `room:toggle_ready`):** Mỗi người chọn 1 trong các bộ bài tự tạo (lấy từ `localStorage`) hoặc 4 bộ bài mẫu. Server chạy `validateDeck()` xác thực hợp lệ. Khi cả 2 bấm *Sẵn Sàng*, server tung đồng xu chọn người đi trước (`COIN_FLIP`), khởi tạo `GameState` và phát sự kiện bắt đầu trận.
4. **Đấu bài thời gian thực:**
* Mỗi hành động từ client (`game:action`) được server kiểm tra quyền lượt / quyền ưu tiên Chain rồi đưa vào `dispatch(state, action)`.
* **Fog of War (Chống soi bài — BẮT BUỘC):** Trước khi gửi state qua socket cho người chơi X, server chạy `sanitizeGameStateForPlayer(state, playerIdX)`:
* Toàn bộ lá trong `opponent.hand`, `opponent.deck`, `opponent.extraDeck` và các lá trên sân địch có `position === 'FACE_DOWN_DEF' | 'FACE_DOWN'` bị ẩn `cardId`, `stats`, `effects` thành `{ instanceId, hidden: true, position, slotIndex }`.
* `deck` của chính mình cũng bị che thứ tự (chỉ gửi `deckCount: number`), tránh mở DevTools xem trước lá sắp rút.




5. **Timer & Kết nối lại (Reconnect):**
* Giới hạn **60 giây/lượt** (reset mỗi khi thực hiện hành động hợp lệ, tối đa 120s/lượt) và **15 giây** cho mỗi cửa sổ phản ứng Chain (hết giờ tự động Pass).
* Nếu 1 người rớt mạng/F5, giữ phòng trong **60 giây** và hiện banner *"Đối thủ đang kết nối lại..."*. Quá 60 giây xử thua `DISCONNECT`.
* Sau khi trận kết thúc, hỗ trợ nút **"Đấu lại (Rematch)"** hoặc **"Đổi bộ bài"** ngay trong cùng phòng mà không cần tạo lại mã.



### 5.2. Hợp Đồng Sự Kiện Socket.io (`packages/shared-engine/src/types/socket.ts`)

```typescript
export interface ClientToServerEvents {
  'room:create': (payload: { displayName: string; sessionToken: string }) => void;
  'room:join': (payload: { roomCode: string; displayName: string; sessionToken: string }) => void;
  'room:select_deck': (payload: { deckName: string; mainDeck: string[]; extraDeck: string[] }) => void;
  'room:toggle_ready': (payload: { ready: boolean }) => void;
  'room:leave': () => void;
  'room:chat': (payload: { message: string }) => void;
  'game:action': (action: GameAction) => void;
  'game:rematch': () => void;
}

export interface ServerToClientEvents {
  'room:updated': (room: PublicRoomState) => void;
  'room:error': (payload: { code: string; message: string }) => void;
  'room:chat': (payload: { senderId: string; senderName: string; message: string; timestamp: number }) => void;
  'game:started': (payload: { initialState: SanitizedGameState; coinWinnerId: string }) => void;
  'game:state_update': (payload: { state: SanitizedGameState; events: VisualEvent[] }) => void;
  'game:action_rejected': (payload: { reason: string }) => void;
  'game:opponent_status': (payload: { connected: boolean; reconnectDeadline?: number }) => void;
}

```

---

## 6. GIAO DIỆN WEB, XƯỞNG TỰ TẠO BỘ BÀI & HỆ THỐNG ẢNH HYBRID (`apps/web`)

### 6.1. Bốn Màn Hình Chính (Trực Quan, Không Rườm Rà)

1. **Trang Chủ (`HomePage`):** Nền sơn mài tối điểm hoa văn trống đồng xoay chậm, 3 hành động nổi bật:
* **Tạo Phòng Chơi Với Bạn** / **Nhập Mã Vào Phòng**
* **Tự Tạo Bộ Bài (Deck Builder)** — mở khóa toàn bộ 143 lá
* **Đấu Thử Với Máy (Solo Test Deck)**


2. **Xưởng Tự Tạo Bộ Bài (`DeckBuilderPage`):**
* Chia 3 cột chuẩn game thẻ bài chuyên nghiệp:
* **Trái (22%):** *Soi Bài Chi Tiết* — phóng to lá đang hover/chọn, hiện đầy đủ Chỉ số, Hệ, Bản Chất, Tags, Hiệu ứng và Tích cổ.
* **Giữa (40%):** *Bộ Bài Của Tôi* — Thanh chọn/tạo mới/nhân bản/xóa bộ bài (lưu `localStorage`); khu vực **Chính Bộ (40–60)** và **Huyền Giới (0–15)** hiển thị dạng lưới gọn; thanh trạng thái hợp lệ màu xanh/đỏ realtime; biểu đồ thanh nhỏ thống kê số lượng Nhân vật / Phép / Bẫy và phân bổ cấp Sao; nút **Xuất/Nhập mã bộ bài (Base64)** để chia sẻ công thức deck với bạn bè.
* **Phải (38%):** *Kho 143 Lá Bài Mở Khóa Sẵn* — Lọc nhanh bằng nút bấm trực quan theo **Loại** (`Tất cả`, `Nhân vật`, `Huyền Giới`, `Phép`, `Trang Bị`, `Bẫy`, `Trận Đồ`), **Hệ Ngũ Hành**, **Bản Chất** (`Thiện`, `Trung Lập`, `Ác`), **Cấp Sao** và ô gõ lọc nhanh theo tên. **Click chuột trái** hoặc **Kéo-Thả** để thêm bài (tự hiện badge `x1/3`, `x2/3`, `x3/3`); **Click chuột phải** trên deck để gỡ nhanh 1 bản sao.




3. **Phòng Chờ (`RoomLobbyPage`):** Hiển thị 2 thẻ người chơi, mã phòng to kèm nút Copy Link, dropdown chọn bộ bài cá nhân hoặc bộ bài mẫu, chat nhanh và nút *Sẵn Sàng*.
4. **Bàn Đấu (`DuelArenaPage`):**
* Góc nhìn perspective 3D nghiêng nhẹ kiểu *Yu-Gi-Oh! Master Duel*; thanh LP động có hiệu ứng tụt máu/hồi máu; thanh 6 Phase giữa bàn đấu để chuyển pha nhanh; tay bài xòe quạt phía dưới.
* Hiển thị rõ chỉ số **đang tăng (xanh lá) / đang giảm (đỏ)** so với chỉ số gốc, biểu tượng tương khắc Ngũ Hành khi kéo chọn mục tiêu tấn công, số lượt còn lại của hiệu ứng khóa và bộ đếm thời gian lượt.
* **Hàng đợi Hoạt Ảnh (Animation Queue):** Đọc mảng `VisualEvent[]` để phát tuần tự (rút bài → chớp hào quang triệu hồi → xếp chồng số thứ tự chuỗi Chain 1, 2, 3 → vệt chém tấn công + rung màn hình + số sát thương bay lên → nổ bài xuống Âm Phủ).
* Hỗ trợ phím tắt tiện lợi + responsive mượt trên laptop lẫn màn hình nhỏ.



### 6.2. Hệ Thống Hình Ảnh Lá Bài Hybrid (`HybridCardArt` + `export-art-prompts.ts`)

Vì dự án có 143 lá bài, bắt buộc cài đặt cơ chế ảnh 2 lớp để **chơi đẹp ngay lập tức và nâng cấp ảnh thật chỉ bằng cách thả file**:

1. **Lớp 1 — Ảnh thật ưu tiên:** Component `HybridCardArt` tự động thử tải `/cards/${card.id}.webp` (ví dụ `public/cards/CHAR_001.webp`) với `loading="lazy"`.
2. **Lớp 2 — Đồ họa SVG Nghệ Thuật tự động (`ProceduralSvgArt.tsx`):** Nếu file ảnh chưa tồn tại (`onError`), tự động render bức vẽ vector SVG giàu chi tiết dựa trên thuộc tính của lá bài:
* Nền chuyển sắc (Radial/Linear Gradient) theo Hệ Ngũ Hành (`KIM`: vàng bạch kim, `MOC`: lục bảo, `THUY`: lam sâu, `HOA`: đỏ son, `THO`: hổ phách, `THAN`: vàng kim hào quang, `MA`: tím huyền đêm).
* Họa tiết chìm truyền thống (trống đồng, mây ngũ sắc, sóng nước, ngọn lửa, sương tà).
* Biểu tượng trung tâm phân loại theo `tags` & `category` (Vương miện/Rồng cho Thần Thoại, Gươm/Cờ cho Anh Hùng, Quạt/Sách cho Mưu Sĩ, Mặt nạ/Mắt yêu cho Yêu Ma, Cuộn phép, Khiên trang bị, Cạm bẫy).
* Khung lá bài phân màu chuẩn (Nhân vật Hiệu ứng: cam đồng; Huyền Giới: tím hoàng gia; Phép: xanh ngọc; Bẫy: đỏ mận; Thần Thoại SSR: viền vàng kim có hiệu ứng **3D Holographic Foil** khi di chuột).


3. **Script tạo Prompt vẽ ảnh AI hàng loạt (`scripts/export-art-prompts.ts`):**
* Đọc toàn bộ 143 lá từ `packages/shared-engine/src/data/` và xuất ra file `art-prompts.json` gồm `{ id, filename: "${id}.webp", prompt }` ghép tự động phần mô tả riêng của từng lá với chuỗi khóa phong cách đồng nhất:
`"Vietnamese mythological trading card game artwork, modern Vietnamese lacquer painting (Sơn Mài) mixed with dark fantasy anime illustration, gold leaf accents, dramatic rim lighting, centered composition, no text, no watermark, 1:1 square aspect ratio"`.
* Chỉ cần chạy công cụ tạo ảnh (Imagen/Flux/Midjourney) theo file JSON này và thả ảnh vào `apps/web/public/cards/` là toàn bộ 143 lá tự động hiển thị tranh thật không cần sửa một dòng code nào.



---

## 7. LỘ TRÌNH TRIỂN KHAI TỪNG GIAI ĐOẠN (BẮT BUỘC THỰC HIỆN TUẦN TỰ)

Tuyệt đối không viết code mẫu rút gọn hoặc bỏ qua hiệu ứng. Hãy thực hiện lần lượt theo 6 mốc sau; **sau mỗi mốc phải chạy kiểm tra `npm run typecheck` và `npm run build` (kèm `npm test` với engine) đảm bảo 0 lỗi trước khi chuyển sang mốc kế tiếp**:

1. **Mốc 1 — Khởi tạo Monorepo & Lõi Luật Chơi (`packages/shared-engine`):**
* Thiết lập workspaces, TypeScript strict, Vitest.
* Hoàn thiện toàn bộ types, `init.ts`, `phases.ts`, `stats.ts`, `combat.ts` (có Ngũ Hành & Battle Replay), `chain.ts` (LIFO + Spell Speed 1/2/3), `primitives.ts`, `sanitizer.ts` (Fog of War).
* Viết tối thiểu 20 unit tests kiểm tra: hiến tế theo sao, sát thương xuyên thủ, khắc hệ Ngũ Hành, giải quyết chuỗi 3 mắt xích (Phép → Bẫy → Phản Kích), và xác nhận `sanitizer` che kín tay/úp bài đối thủ.


2. **Mốc 2 — Nạp Đủ 143 Lá Bài, Bộ Thông Dịch Hiệu Ứng & 4 Bộ Bài Mẫu:**
* Hoàn thiện `characters.ts` (100 lá), `extraDeck.ts` (3 lá), `spells.ts` (28 lá), `traps.ts` (12 lá), `starterDecks.ts` (4 bộ 40 lá), `effectResolver.ts` và `aiBot.ts`.
* Viết test xác minh 100% `cardId` có hiệu ứng đăng ký hợp lệ và cả 4 bộ bài mẫu đều qua `validateDeck()`.


3. **Mốc 3 — Authoritative PvP Server (`apps/server`):**
* Hoàn thiện Express + Socket.io, `roomManager.ts`, `matchController.ts`, mã phòng 6 ký tự, chọn bộ bài, đồng bộ `SanitizedGameState`, turn timer 60s / chain timer 15s, xử lý reconnect 60s và rematch.


4. **Mốc 4 — Giao Diện Xưởng Tạo Bộ Bài & Hệ Thống Ảnh Hybrid (`apps/web`):**
* Hoàn thiện `CardFrame3D`, `HybridCardArt`, `ProceduralSvgArt`, `CardInspector`, `HomePage`, `DeckBuilderPage` (tự tạo/sửa/xóa/nhân bản/export-import deck lưu `localStorage`, mở khóa sẵn 143 lá) và script `export-art-prompts.ts`.


5. **Mốc 5 — Phòng Chờ PvP & Bàn Đấu Hoàn Chỉnh (`apps/web`):**
* Hoàn thiện `RoomLobbyPage` (hỗ trợ URL `/room/:code`), `DuelArenaPage` (chơi được cả PvP Online và Solo Test AI), đầy đủ modal chọn mục tiêu / chọn hiến tế / popup phản kích chuỗi, hàng đợi hoạt ảnh và `soundEngine.ts`.


6. **Mốc 6 — Kiểm Thử Tích Hợp & Rà Soát Edge-Case:**
* Chạy kiểm thử luồng 2 trình duyệt đấu PvP song song (tạo phòng → vào bằng link → mỗi bên dùng bộ bài tự tạo → kích hoạt bẫy nối chuỗi → F5 một bên để kiểm tra tự kết nối lại → kết thúc trận và Rematch).
* Kiểm tra các edge-case: đầy 5 ô sân, hết bài rút, hủy trang bị khi bài mang bị phá, trả bài cướp cuối lượt, bài bị khóa ô không thể triệu hồi đè.



**Bắt đầu ngay với Mốc 1:** Tạo cấu trúc thư mục monorepo, cấu hình `package.json` / `tsconfig.json` và triển khai đầy đủ phần lõi `packages/shared-engine` kèm unit tests, sau đó báo cáo kết quả chạy test trước khi chuyển sang Mốc 2.

---

Bạn chỉ cần lưu toàn bộ nội dung từ tiêu đề `# TECHNICAL SPECIFICATION...` trở xuống vào file `GAME_SPEC.md` ở thư mục dự án rồi giao cho coder (hoặc đưa vào Gemini CLI / Cursor / Claude Code với câu lệnh *"Đọc `GAME_SPEC.md` và thực hiện lần lượt từ Mốc 1 đến Mốc 6"*). Nếu muốn sinh luôn file `art-prompts.json` cho đợt đầu (ví dụ 20 nhân vật nổi tiếng nhất như Lạc Long Quân, Sơn Tinh, Thánh Gióng, Trần Hưng Đạo, Thủy Tinh...) để test trước ảnh thật, bạn cứ nói mình xuất ngay cho bạn.