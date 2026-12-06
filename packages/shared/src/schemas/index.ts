import { z } from 'zod';

// ---------------- 1. Auth & Identity ----------------
export const UserRoleSchema = z.enum(['student', 'club_lead', 'advisor', 'admin']);

export const LoginSchema = z.object({
  studentId: z.string().min(3).max(32),
  password: z.string().min(4).max(64),
});

export const RegisterSchema = z.object({
  studentId: z.string().regex(/^[UMD]\d{9}$|^admin\w*$|^advisor\w*$/i, '请输入华中大学号格式（如 U000000001）'),
  name: z.string().min(2).max(32),
  email: z.string().email(),
  college: z.string().min(2).max(64),
  major: z.string().min(2).max(64),
  dormArea: z.enum(['韵苑', '沁苑', '紫菘', '西区']).default('韵苑'),
  password: z.string().min(6).max(64),
});

export const MockSsoSchema = z.object({
  role: UserRoleSchema,
});

// ---------------- 2. Dashboard Cards ----------------
export const DashboardCardPrefSchema = z.object({
  cardId: z.string().min(1),
  visible: z.boolean(),
  order: z.number().int().min(0).max(50),
});

export const UpdateDashboardPrefsSchema = z.object({
  cards: z.array(DashboardCardPrefSchema).min(1),
});

// ---------------- 3. Academic & Timeline ----------------
export const CreateReviewSchema = z.object({
  courseId: z.string().min(1),
  rating: z.number().min(1).max(5),
  workload: z.number().min(1).max(5),
  grading: z.number().min(1).max(5),
  semester: z.string().default('2026秋'),
  comment: z.string().min(5).max(1000),
  anonymous: z.boolean().default(true),
});

export const CreateDeadlineSchema = z.object({
  title: z.string().min(2).max(120),
  courseCode: z.string().optional(),
  category: z.enum(['assignment', 'exam', 'project', 'personal']).default('assignment'),
  dueAt: z.string().min(10),
  location: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
});

export const ImportScheduleSchema = z.object({
  format: z.enum(['json', 'ics', 'hust_text']),
  payload: z.string().min(2),
});

// ---------------- 4. Study Room Booking ----------------
export const CreateBookingSchema = z.object({
  roomId: z.string().min(1),
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式需为 YYYY-MM-DD'),
  startSlot: z.number().int().min(8).max(21),
  endSlot: z.number().int().min(9).max(22),
  purpose: z.string().min(2).max(120).default('课程小组研讨 / 自习'),
  attendeesCount: z.number().int().min(1).max(16).default(1),
}).refine((d) => d.endSlot > d.startSlot && d.endSlot - d.startSlot <= 4, {
  message: '单次预约时长须在 1~4 小时内',
});

export const CheckInBookingSchema = z.object({
  checkInCode: z.string().min(4).max(12),
});

// ---------------- 5. Map & Navigation ----------------
export const RouteQuerySchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  strategy: z.enum(['fastest', 'sheltered', 'accessible']).default('fastest'),
});

// ---------------- 6. Community (TreeHole + PeerEval) ----------------
export const CreateTreeHolePostSchema = z.object({
  content: z.string().min(3).max(2000),
  tag: z.enum(['喻园日常', '学习科研', '美食测评', '求助打听', '情感树洞', '吐槽建议', '组队招募']).default('喻园日常'),
  isAnonymous: z.boolean().default(true),
});

export const CreateTreeHoleCommentSchema = z.object({
  content: z.string().min(1).max(1000),
  replyToCommentId: z.string().optional(),
});

export const ReportTreeHoleSchema = z.object({
  reason: z.string().min(3).max(200),
});

export const CreatePeerEvalSessionSchema = z.object({
  courseName: z.string().min(2).max(100),
  teamName: z.string().min(2).max(80),
  dueAt: z.string().min(10),
  members: z.array(z.string().min(1)).min(2).max(10),
});

export const SubmitPeerEvalSchema = z.object({
  ratings: z.array(
    z.object({
      memberName: z.string().min(1),
      contribution: z.number().int().min(1).max(5),
      collaboration: z.number().int().min(1).max(5),
      codeQuality: z.number().int().min(1).max(5),
      feedback: z.string().max(400).default(''),
    })
  ).min(1),
});

// ---------------- 7. Market, Lost & Found, Errands, Chat ----------------
export const CreateMarketItemSchema = z.object({
  title: z.string().min(2).max(100),
  description: z.string().min(5).max(1500),
  price: z.number().min(0).max(50000),
  originalPrice: z.number().min(0).max(50000).optional(),
  category: z.enum(['教材资料', '数码电子', '代步骑行', '生活日用', '运动健身', '其他']).default('教材资料'),
  campusZone: z.enum(['韵苑', '沁苑', '紫菘', '西区', '东九/主区']).default('韵苑'),
  condition: z.enum(['全新', '九五新', '九成新', '八成新']).default('九成新'),
});

export const CreateLostFoundSchema = z.object({
  type: z.enum(['lost', 'found']),
  title: z.string().min(2).max(100),
  description: z.string().min(4).max(1000),
  location: z.string().min(2).max(80),
  contactHint: z.string().min(2).max(80),
  itemCategory: z.enum(['校园卡', '电子设备', '钥匙/雨伞', '书籍证件', '其他']).default('校园卡'),
});

export const CreateErrandSchema = z.object({
  title: z.string().min(2).max(100),
  description: z.string().min(4).max(600),
  pickupLocation: z.string().min(2).max(80),
  dropoffLocation: z.string().min(2).max(80),
  reward: z.number().min(1).max(200),
  deadlineAt: z.string().min(10),
});

export const SendChatMessageSchema = z.object({
  receiverId: z.string().min(1),
  contextType: z.enum(['market', 'errand', 'lost_found', 'direct']).default('market'),
  contextId: z.string().optional(),
  content: z.string().min(1).max(1000),
});

// ---------------- 8. Clubs & Events ----------------
export const CreateClubApplicationSchema = z.object({
  department: z.string().min(1).max(60),
  intro: z.string().min(10).max(1000),
  portfolioUrl: z.string().max(250).optional(),
});

export const UpdateClubApplicationStatusSchema = z.object({
  status: z.enum(['INTERVIEWING', 'APPROVED', 'REJECTED', 'WITHDRAWN']),
  reviewerNote: z.string().max(400).optional(),
});

export const CreateCampusEventSchema = z.object({
  clubId: z.string().min(1),
  title: z.string().min(2).max(120),
  description: z.string().min(5).max(1500),
  location: z.string().min(2).max(80),
  startAt: z.string().min(10),
  endAt: z.string().min(10),
  capacity: z.number().int().min(5).max(2000).default(100),
  category: z.enum(['技术沙龙', '文体音乐', '志愿公益', '科创竞赛', '招新宣讲']).default('技术沙龙'),
});

// ---------------- Shared Domain Interfaces ----------------
export interface UserProfile {
  id: string;
  studentId: string;
  name: string;
  email: string;
  role: z.infer<typeof UserRoleSchema>;
  college: string;
  major: string;
  dormArea: string;
  avatarColor: string;
}

export interface ScheduleSlot {
  id: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  teacher: string;
  dayOfWeek: number; // 1 = Mon ... 7 = Sun
  startSlot: number; // 1..12
  endSlot: number;   // 1..12
  weekMask: number;  // Bitmask for weeks 1..20
  weeksText: string;
  buildingId: string;
  buildingName: string;
  roomCode: string;
  credits: number;
  color: string;
}
