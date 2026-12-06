import { migrateCampusNames } from './migrateCampusNames.js';
import { rangeToWeekMask } from '@hustlife/shared';
import { getDb, type DbAdapter } from './client.js';
import { deriveAnonHash, derivePostAlias, hashPassword } from '../../middleware/security.js';

const SALON_DESCRIPTION = '本次沙龙讨论前后端接口设计、匿名身份验证与云端部署。';

export const DEFAULT_DASHBOARD_CARDS = [
  { cardId: 'today_schedule', visible: true, order: 0 },
  { cardId: 'deadlines', visible: true, order: 1 },
  { cardId: 'canteens', visible: true, order: 2 },
  { cardId: 'shuttle', visible: true, order: 3 },
  { cardId: 'campus_card', visible: true, order: 4 },
  { cardId: 'study_booking', visible: true, order: 5 },
  { cardId: 'treehole_hot', visible: true, order: 6 },
  { cardId: 'market_picks', visible: true, order: 7 },
];

/**
 * 华中科技大学（1037森林大学）全场景逼真校园种子数据
 * 幂等执行：仅在数据库为空时初始化，重复调用安全无副作用
 */
export function seedDatabase(db: DbAdapter = getDb(), force = false) {
  const existing = db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM users`);
  if (!force && existing && existing.cnt > 0) {
    migrateCampusNames(db);
    // 只更新旧版预置活动的原始文案，保留已经编辑过的活动介绍。
    db.run('UPDATE campus_events SET description = ? WHERE id = ? AND description = ?', [
      SALON_DESCRIPTION,
      'ev-se-salon',
      '从 NUSMods、TUM-Dev 等顶级高校开源项目出发，拆解前后端契约、匿名鉴权与零成本云端部署实践。',
    ]);
    return { seeded: false, reason: 'already_populated' };
  }

  const pwdHash = hashPassword('hust1037');
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const in2Days = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const in5Days = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);

  db.transaction(() => {
    // 1. Users (4 角色完整覆盖 RBAC 演示)
    const users = [
      // 本地演示身份
      ['u-student', 'U000000001', '华华', 'student@example.invalid', pwdHash, 'student', '华中科技大学', '计算机科学与技术', '韵苑', '#004C97'],
      ['u-clublead', 'U000000002', '小小', 'club@example.invalid', pwdHash, 'club_lead', '华中科技大学', 'HustLife 项目组', '沁苑', '#1E7E5A'],
      ['u-advisor', 'advisor01', '辅导员', 'advisor@example.invalid', pwdHash, 'advisor', '华中科技大学', '辅导员岗位账号', '主区', '#B45309'],
      ['u-admin', 'admin01', '科科', 'admin@example.invalid', pwdHash, 'admin', '华中科技大学', 'HustLife 项目组', '主区', '#7C2D12'],
    ];
    for (const u of users) {
      db.run(
        `INSERT OR IGNORE INTO users (id, student_id, name, email, password_hash, role, college, major, dorm_area, avatar_color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        u
      );
      db.run(
        `INSERT OR IGNORE INTO user_dashboard_prefs (user_id, cards_json) VALUES (?, ?)`,
        [u[0], JSON.stringify(DEFAULT_DASHBOARD_CARDS)]
      );
    }

    // 2. 华中科技大学校园地图节点（东西长轴真实布局：西区 -> 主区 -> 东区 -> 韵苑）
    const mapNodes = [
      ['zisong', '紫菘学生公寓', '紫菘', ['zs', 'zisong', '紫菘公寓', '西边宿舍'], 'dorm', '紫菘', 85, 195, '西区大型本科生公寓群，毗邻西十二教学楼与紫菘食堂。', '24小时门禁开放', ['宿舍', '菜鸟驿站', '洗衣房']],
      ['west-12', '西十二教学楼', '西十二', ['x12', 'xi12', 'xishier', '西12'], 'academic', '西区', 155, 340, '华中大西区标志性大型公共教学楼，承接大量高数、大物与专业核心课。', '07:00 - 22:30', ['空调', '自习室', '电源插座']],
      ['west-1-canteen', '西一食堂', '西一', ['x1', 'xiyi', '西一餐厅'], 'canteen', '西区', 195, 210, '西区高人气老牌食堂，脆皮鸡拌饭、瓦罐蒸菜深受好评。', '06:30 - 20:30', ['早餐', '大众菜', '性价比高']],
      ['old-lib', '老图书馆（西区）', '老图', ['laotu', 'oldlib', '西区图书馆'], 'library', '西区', 275, 295, '充满历史底蕴的经典阅览室，安静氛围浓厚，考前一位难求。', '08:00 - 22:00', ['静读区', '预约座位', 'Wi-Fi']],
      ['youth-park', '青年园', '青年园', ['qny', 'qingnianyuan', '公园'], 'landmark', '主区', 315, 435, '华中大“森林大学”核心绿地，梧桐参天、绿荫如盖，晨读散步圣地。', '全天开放', ['森林大学', '梧桐林荫', '散步']],
      ['south-gate', '南大门（毛像广场）', '南大门', ['ndm', 'nandamen', '南一门', '毛像'], 'landmark', '主区', 425, 515, '华中科技大学主校门与地标广场，校内小白始发核心枢纽。', '全天开放', ['地标打卡', '校车枢纽', '地铁2号线']],
      ['south-1', '南一楼', '南一楼', ['n1', 'nanyilou', '软件学院'], 'academic', '主区', 495, 430, '主区经典科研教学大楼，临近南大门与光电信息大楼。', '07:00 - 22:30', ['专业课', '实验室', '空调']],
      ['main-lib', '图书馆主馆（逸夫馆）', '主图', ['zhutu', 'mainlib', '主图书馆', '逸夫馆'], 'library', '主区', 445, 325, '华中大核心现代化图书馆，配备多间小组研讨室（GSR）与高速千兆网。', '07:30 - 22:30', ['研讨室预约', '空调', '插座充足']],
      ['zuiwan', '醉晚亭', '醉晚亭', ['zwt', 'zuiwanting', '荷花池'], 'landmark', '主区', 400, 215, '喻园最具诗意的湖心亭台，夏赏荷花秋赏银杏，傍晚光影绝美。', '全天开放', ['打卡胜地', '银杏', '夜景']],
      ['baijing', '百景园餐厅', '百景园', ['bjy', 'baijingyuan', '网红食堂'], 'canteen', '主区', 515, 235, '华中大“美食帝国”顶流网红食堂！三层汇聚全国各地风味与深夜夜宵。', '06:30 - 22:00', ['网红食堂', '瓦罐汤', '麻辣香锅', '夜宵']],
      ['qinyuan', '沁苑学生公寓', '沁苑', ['qy', 'qinyuan', '沁苑宿舍'], 'dorm', '沁苑', 525, 115, '紧邻喻家山脚与百景园，绿化极佳，通往主区与东区均十分便捷。', '24小时门禁开放', ['宿舍', '近百景园', '近山脚']],
      ['qiming', '启明学院', '启明学院', ['qm', 'qiming', '亮胜楼', '创客空间'], 'academic', '主区', 605, 355, '华中大创新创业教育高地，联创、Dian、冰岩等明星学生技术团队大本营。', '08:00 - 22:30', ['创客空间', '技术团队', '研讨室']],
      ['cs-building', '计算机学院（东五楼）', '东五楼', ['cs', 'd5', 'dongwu', '计算机学院'], 'academic', '东区', 665, 285, '计算机科学与技术学院所在楼宇，软件工程、系统能力实验核心区。', '07:30 - 22:30', ['机房', '实验楼', '教研室']],
      ['dongyi-canteen', '东一食堂', '东一', ['d1', 'dongyi', '东一餐厅'], 'canteen', '东区', 715, 375, '东区学生最常光顾的宝藏食堂，武汉牛肉粉、卤味小碗菜口碑爆棚。', '06:30 - 20:30', ['牛肉粉', '小碗菜', '近东九']],
      ['east-9', '东九教学楼', '东九', ['d9', 'dongjiu', '东9', '东九楼'], 'academic', '东区', 785, 440, '亚洲单体面积领先的超级教学楼（A/B/C/D四栋连体），华科东区学术心脏。', '07:00 - 22:30', ['ABCD连体', '超大教学楼', '空教室多']],
      ['east-12', '东十二教学楼', '东十二', ['d12', 'dongshier', '东12'], 'academic', '东区', 855, 345, '东区现代化教学楼，邻近韵苑与东九，设备崭新、插座丰富。', '07:00 - 22:30', ['现代化教室', '插座丰富', '近韵苑']],
      ['juewangpo', '绝望坡（东区坡道）', '绝望坡', ['jwp', 'juewangpo', '陡坡'], 'landmark', '东区', 825, 225, '华科人集体记忆：从东九/东十二回韵苑必经长坡，骑车上坡堪称腿部力量测试！', '全天开放', ['陡坡提醒', '华科名梗', '骑行挑战']],
      ['yunyuan-canteen', '韵苑公寓 & 韵苑食堂', '韵苑', ['yy', 'yunyuan', '韵苑食堂', '韵苑宿舍'], 'dorm', '韵苑', 920, 155, '东区超大规模学生社区与美食集散地，涵盖韵苑大食堂、菜鸟驿站与运动场。', '06:30 - 22:30', ['热干面', '超大生活区', '校车终点']],
      ['guanggu-gym', '光谷体育馆', '光谷体育馆', ['ggtyg', 'gym', '体育馆', '光体'], 'sports', '东区', 720, 520, '举办毕业典礼、森林音乐节与羽毛球/篮球赛的宏伟体育场馆。', '08:00 - 21:30', ['羽毛球', '森林音乐节', '校车经停']],
    ];
    for (const n of mapNodes) {
      db.run(
        `INSERT INTO map_nodes (id, name, short_name, aliases_json, category, zone, x, y, description, open_hours, tags_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [n[0], n[1], n[2], JSON.stringify(n[3]), n[4], n[5], n[6], n[7], n[8], n[9], JSON.stringify(n[10])]
      );
    }

    // 3. 华中大校园路网边（含梧桐林荫与绝望坡陡坡标注！）
    const mapEdges: Array<[string, string, string, number, number, number, string]> = [
      ['e1', 'zisong', 'west-1-canteen', 320, 1, 0, '紫菘林荫道'],
      ['e2', 'zisong', 'west-12', 420, 1, 0, '西十二北路'],
      ['e3', 'west-1-canteen', 'west-12', 360, 1, 0, '西区梧桐大道'],
      ['e4', 'west-1-canteen', 'old-lib', 310, 1, 0, '西一至老图步道'],
      ['e5', 'west-12', 'old-lib', 340, 1, 0, '求是西路'],
      ['e6', 'west-12', 'youth-park', 430, 1, 0, '青年园西径'],
      ['e7', 'old-lib', 'zuiwan', 390, 1, 0, '喻园北路'],
      ['e8', 'old-lib', 'main-lib', 410, 1, 0, '图书馆连廊大道'],
      ['e9', 'youth-park', 'south-gate', 360, 1, 0, '南大门主轴大道'],
      ['e10', 'youth-park', 'main-lib', 380, 1, 0, '森林梧桐中路'],
      ['e11', 'south-gate', 'main-lib', 450, 0, 0, '中心广场礼仪大道'],
      ['e12', 'south-gate', 'south-1', 310, 1, 0, '南一楼林荫路'],
      ['e13', 'main-lib', 'zuiwan', 290, 1, 0, '醉晚荷塘小径'],
      ['e14', 'main-lib', 'baijing', 320, 1, 0, '百景干饭通道'],
      ['e15', 'main-lib', 'south-1', 340, 1, 0, '科技楼南路'],
      ['e16', 'zuiwan', 'baijing', 270, 1, 0, '喻家山麓步道'],
      ['e17', 'zuiwan', 'qinyuan', 410, 1, 0, '沁苑西林道'],
      ['e18', 'baijing', 'qinyuan', 330, 1, 0, '沁苑南入口路'],
      ['e19', 'baijing', 'cs-building', 420, 1, 0, '东五楼林荫路'],
      ['e20', 'south-1', 'qiming', 350, 1, 0, '启明创客大道'],
      ['e21', 'qiming', 'cs-building', 260, 1, 0, '紫荆东路'],
      ['e22', 'qiming', 'dongyi-canteen', 340, 1, 0, '东区主干道'],
      ['e23', 'qiming', 'guanggu-gym', 490, 0, 0, '体育馆西大道'],
      ['e24', 'cs-building', 'dongyi-canteen', 280, 1, 0, '东五至东一小路'],
      ['e25', 'cs-building', 'juewangpo', 430, 1, 1, '绝望坡西侧爬坡道'],
      ['e26', 'dongyi-canteen', 'east-9', 290, 1, 0, '东九西门通道'],
      ['e27', 'east-9', 'guanggu-gym', 360, 0, 0, '东九南广场'],
      ['e28', 'east-9', 'east-12', 350, 1, 0, '东九至东十二连廊路'],
      ['e29', 'east-12', 'juewangpo', 280, 0, 1, '绝望坡主陡坡（骑行慎入）'],
      ['e30', 'juewangpo', 'yunyuan-canteen', 300, 1, 1, '绝望坡北段直通韵苑'],
      ['e31', 'east-12', 'yunyuan-canteen', 820, 1, 0, '韵苑东侧平缓绕行绿道（无障碍友好）'],
      ['e32', 'qinyuan', 'yunyuan-canteen', 950, 1, 0, '喻家山南麓平缓绿道'],
    ];
    for (const e of mapEdges) {
      db.run(
        `INSERT INTO map_edges (id, from_id, to_id, distance_meters, sheltered, steep_slope, road_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        e
      );
    }

    // 4. 华中大核心课程与教学班（精心包含周一 东九->西十二 连堂“跨区奔袭高危预警”场景！）
    const courses = [
      ['c-se', 'CS301', '软件工程', '计算机科学与技术学院', 3.0, '专业必修', '系统讲授软件工程 3.0、敏捷协作、UML 建模、架构设计与智能化软件开发实践。'],
      ['c-os', 'CS302', '操作系统原理', '计算机科学与技术学院', 4.0, '专业必修', '深入剖析进程调度、虚拟内存、文件系统与内核同步原语，配备硬核实验。'],
      ['c-net', 'CS305', '计算机网络', '计算机科学与技术学院', 3.5, '专业必修', '自顶向下覆盖 HTTP/TCP/IP/路由协议与网络安全，结合抓包与 Socket 编程。'],
      ['c-ml', 'AI204', '机器学习基础', '人工智能与自动化学院', 3.0, '专业选修', '涵盖监督/无监督学习、集成学习、神经网络与实践项目评估。'],
      ['c-db', 'CS210', '数据库系统原理', '计算机科学与技术学院', 3.5, '专业必修', '关系代数、SQL 优化、B+树索引、MVCC 事务隔离与分布式存储入门。'],
      ['c-algo', 'CS203', '算法设计与分析', '计算机科学与技术学院', 3.0, '专业必修', '分治、贪心、动态规划、图论最短路与 NP 完全理论。'],
      ['c-math', 'MA101', '高等数学（上）', '数学与统计学院', 5.5, '通识必修', '华科工科基石课程，微积分与微分方程系统训练。'],
      ['c-his', 'GE112', '喻家山文化与现代中国', '人文学院', 2.0, '通识选修', '高人气人文通识课，结课报告形式友好，给分极佳。'],
    ];
    for (const c of courses) {
      db.run(`INSERT INTO courses (id, code, name, college, credits, category, description) VALUES (?, ?, ?, ?, ?, ?, ?)`, c);
    }

    const w1_16 = rangeToWeekMask(1, 16, 'all');
    const w1_12 = rangeToWeekMask(1, 12, 'all');
    const wOdd = rangeToWeekMask(1, 16, 'odd');

    const sections = [
      ['sec-se-1', 'c-se', '软件工程课程组', 1, 1, 2, w1_16, '1-16周', 'east-9', '东九教学楼', 'D302', 120, 114, '#004C97'],
      ['sec-se-2', 'c-se', '软件工程课程组', 3, 3, 4, w1_16, '1-16周', 'east-9', '东九教学楼', 'D302', 120, 114, '#004C97'],
      // 故意安排周一 3-4 在西十二，演示 东九 -> 西十二 跨区奔袭高危预警！
      ['sec-os-1', 'c-os', '操作系统课程组', 1, 3, 4, w1_16, '1-16周', 'west-12', '西十二教学楼', 'N204', 150, 146, '#B91C1C'],
      ['sec-os-2', 'c-os', '操作系统课程组', 4, 3, 4, w1_16, '1-16周', 'west-12', '西十二教学楼', 'N204', 150, 146, '#B91C1C'],
      ['sec-net-1', 'c-net', '计算机网络课程组', 2, 1, 2, w1_16, '1-16周', 'east-9', '东九教学楼', 'C102', 140, 128, '#1E7E5A'],
      ['sec-net-2', 'c-net', '计算机网络课程组', 4, 5, 6, w1_16, '1-16周', 'east-9', '东九教学楼', 'C102', 140, 128, '#1E7E5A'],
      ['sec-ml-1', 'c-ml', '机器学习课程组', 2, 5, 6, w1_12, '1-12周', 'east-12', '东十二教学楼', '201', 100, 92, '#7C3AED'],
      ['sec-db-1', 'c-db', '数据库课程组', 3, 5, 6, w1_16, '1-16周', 'south-1', '南一楼', '215', 110, 97, '#D97706'],
      ['sec-algo-1', 'c-algo', '算法课程组', 5, 1, 2, w1_16, '1-16周', 'cs-building', '计算机学院（东五楼）', '312', 90, 84, '#0284C7'],
      // 未选课程（供学生在选课界面体验加课 & 冲突检测）
      ['sec-his-1', 'c-his', '校史公选课程组', 2, 1, 2, wOdd, '1-15单周', 'east-9', '东九教学楼', 'A105', 180, 165, '#0F766E'],
      ['sec-math-1', 'c-math', '数学课程组', 5, 3, 4, w1_16, '1-16周', 'west-12', '西十二教学楼', 'N101', 200, 191, '#4338CA'],
    ];
    for (const s of sections) {
      db.run(
        `INSERT INTO course_sections (id, course_id, teacher, day_of_week, start_slot, end_slot, week_mask, weeks_text, building_id, building_name, room_code, capacity, enrolled_count, color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        s
      );
    }

    // 为学生与社团负责人初始化课表选课
    const defaultEnrolled = ['sec-se-1', 'sec-se-2', 'sec-os-1', 'sec-os-2', 'sec-net-1', 'sec-net-2', 'sec-ml-1', 'sec-db-1', 'sec-algo-1'];
    for (const uid of ['u-student', 'u-clublead']) {
      for (const sid of defaultEnrolled) {
        db.run(`INSERT INTO user_enrollments (id, user_id, section_id) VALUES (?, ?, ?)`, [`enr-${uid}-${sid}`, uid, sid]);
      }
    }

    // 5. 选课社区评课
    const reviews = [
      ['rev-1', 'c-se', 'u-clublead', '匿名华科人', 4.9, 3.8, 4.7, '2026春', '老师们非常紧跟软件工程前沿，鼓励结合 AI 辅助架构设计与真实项目落地，只要认真做完课设给分超级友好！', 42],
      ['rev-2', 'c-os', 'u-student', '匿名华科人', 4.7, 4.8, 4.1, '2026春', '神课但实验真的很硬核！写完页表和调度器对底层彻底通透。温馨提示：千万别和东九的课连堂排在西十二，亲测跑断腿！', 68],
      ['rev-3', 'c-net', 'u-clublead', '小小', 4.6, 3.5, 4.5, '2026春', '抓包实验清晰明了，重点突出，考前把课堂 PPT 和历年卷刷一遍稳拿 90+。', 29],
      ['rev-4', 'c-ml', 'u-student', '匿名华科人', 4.8, 4.0, 4.6, '2026春', '推导严谨又不枯燥，期末大作业可以自己选校园场景做检索或推荐，收获极大。', 35],
      ['rev-5', 'c-his', 'u-clublead', '匿名华科人', 4.9, 1.8, 4.9, '2026春', '喻家山宝藏公选课！老师讲武汉和华科建校史特别有感染力，工作量极小，强推。', 91],
    ];
    for (const r of reviews) {
      db.run(
        `INSERT INTO course_reviews (id, course_id, user_id, author_display, rating, workload, grading, semester, comment, likes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        r
      );
    }

    // 6. 统一时间流 DDL
    const deadlines = [
      ['ddl-1', 'u-student', '《软件工程》课程设计架构评审与代码提交', 'CS301', 'project', `${in2Days}T23:59:00`, '东九教学楼 D302 / Gitee', 'high', 0],
      ['ddl-2', 'u-student', '操作系统 Lab3：虚拟内存缺页中断实验报告', 'CS302', 'assignment', `${in5Days}T22:00:00`, '华中大在线实验平台', 'high', 0],
      ['ddl-3', 'u-student', '计算机网络期中随堂测验', 'CS305', 'exam', `${tomorrow}T14:00:00`, '东九教学楼 C102', 'medium', 0],
      ['ddl-4', 'u-student', '数据库 ER 建模与 B+树索引作业', 'CS210', 'assignment', `${in5Days}T18:00:00`, '南一楼 215', 'low', 0],
    ];
    for (const d of deadlines) {
      db.run(
        `INSERT INTO academic_deadlines (id, user_id, title, course_code, category, due_at, location, priority, completed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        d
      );
    }

    // 7. 多学期成绩记录（用于 GPA 趋势图）
    const grades = [
      ['g-1', 'u-student', 'MA101', '高等数学（上）', 5.5, 92, '2024秋'],
      ['g-2', 'u-student', 'CS101', 'C语言程序设计', 4.0, 95, '2024秋'],
      ['g-3', 'u-student', 'PH101', '大学物理（一）', 4.0, 86, '2025春'],
      ['g-4', 'u-student', 'CS201', '数据结构', 4.0, 94, '2025春'],
      ['g-5', 'u-student', 'CS202', '计算机组成原理', 4.5, 89, '2025秋'],
      ['g-6', 'u-student', 'CS208', '离散数学', 3.5, 91, '2025秋'],
      ['g-7', 'u-student', 'CS210', '数据库系统原理', 3.5, 93, '2026春'],
      ['g-8', 'u-student', 'CS305', '计算机网络', 3.5, 90, '2026春'],
    ];
    for (const g of grades) {
      db.run(`INSERT INTO grade_records (id, user_id, course_code, course_name, credits, score, semester) VALUES (?, ?, ?, ?, ?, ?, ?)`, g);
    }

    // 8. 自习室与研讨室（GSR）
    const rooms = [
      ['rm-main-401', '主图 401 智汇研讨室', 'main-lib', '图书馆主馆（逸夫馆）', '4F', 8, ['4K投屏', '白板', '独立空调', '千兆网口'], 'seminar'],
      ['rm-main-402', '主图 402 喻园研讨间', 'main-lib', '图书馆主馆（逸夫馆）', '4F', 6, ['无线投屏', '白板', '电源排插'], 'seminar'],
      ['rm-old-201', '老图 201 沉浸静读座', 'old-lib', '老图书馆（西区）', '2F', 1, ['护眼台灯', '静音区', '插座'], 'quiet_seat'],
      ['rm-qm-203', '启明学院 Q203 创客研讨室', 'qiming', '启明学院', '2F', 10, ['双屏显示', '白板墙', '高速Wi-Fi'], 'maker'],
      ['rm-d9-105', '东九 D105 课间自习室', 'east-9', '东九教学楼', '1F', 4, ['空调', '电源', '近东一食堂'], 'seminar'],
    ];
    for (const rm of rooms) {
      db.run(
        `INSERT INTO study_rooms (id, name, building_id, building_name, floor, capacity, equipment_json, room_type)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [rm[0], rm[1], rm[2], rm[3], rm[4], rm[5], JSON.stringify(rm[6]), rm[7]]
      );
    }

    db.run(
      `INSERT INTO room_bookings (id, room_id, user_id, booking_date, start_slot, end_slot, purpose, attendees_count, status, check_in_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['bk-seed-1', 'rm-main-401', 'u-student', tomorrow, 14, 16, 'HustLife 软工课程设计架构讨论', 4, 'CONFIRMED', 'HUST401']
    );
    db.run(
      `INSERT INTO room_bookings (id, room_id, user_id, booking_date, start_slot, end_slot, purpose, attendees_count, status, check_in_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['bk-seed-2', 'rm-qm-203', 'u-clublead', today, 19, 21, '联创团队 HackDay 方案评审', 6, 'CHECKED_IN', 'QM2026']
    );

    // 9. 华科“美食帝国”食堂与菜谱快照
    const canteens = [
      ['ct-baijing', '百景园餐厅', '主区', 'baijing', 84, '营业中', '06:30 - 22:00', ['瓦罐煨汤', '川味麻辣香锅', '黑椒铁板牛柳', '港式烧腊'], 4.9],
      ['ct-yunyuan', '韵苑食堂', '韵苑', 'yunyuan-canteen', 66, '营业中', '06:30 - 21:30', ['武汉老字号热干面', '台式卤肉饭', '铁板烤盘饭', '鲜肉汤包'], 4.7],
      ['ct-dongyi', '东一食堂', '东区', 'dongyi-canteen', 52, '营业中', '06:30 - 20:30', ['武汉牛肉粉', '现炒小碗菜', '兰州清真拉面', '蛋肉煎饼'], 4.8],
      ['ct-xiyi', '西一食堂', '西区', 'west-1-canteen', 41, '营业中', '06:30 - 20:30', ['脆皮鸡拌饭', '莲藕排骨汤', '特色蒸菜', '豆皮'], 4.6],
    ];
    for (const ct of canteens) {
      db.run(
        `INSERT INTO canteens (id, name, zone, building_id, crowd_level, status, open_hours, signature_dishes_json, rating)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ct[0], ct[1], ct[2], ct[3], ct[4], ct[5], ct[6], JSON.stringify(ct[7]), ct[8]]
      );
    }

    const menus = [
      ['m-1', 'ct-baijing', '二楼瓦罐窗口', '莲藕排骨瓦罐汤 + 米饭', 13.5, '午餐/晚餐', ['武汉必吃', '热销'], 156],
      ['m-2', 'ct-baijing', '二楼香锅档口', '自选川味麻辣香锅（荤素搭配）', 18.0, '午餐/晚餐', ['微辣/中辣', '网红'], 214],
      ['m-3', 'ct-baijing', '三楼夜宵档', '铁板黑椒鸡排意面', 16.0, '晚餐/夜宵', ['夜宵开放'], 98],
      ['m-4', 'ct-yunyuan', '一楼过早专窗', '芝麻酱热干面 + 蛋酒', 6.5, '早餐', ['地道武汉', '超高性价比'], 312],
      ['m-5', 'ct-yunyuan', '二楼风味区', '照烧鸡腿烤盘饭', 14.0, '午餐/晚餐', ['出餐快'], 128],
      ['m-6', 'ct-dongyi', '一楼汤粉窗', '秘制大块牛肉宽粉', 12.0, '全天', ['东九干饭首选'], 189],
      ['m-7', 'ct-dongyi', '二楼自选区', '湘味农家小炒肉 + 清炒时蔬', 11.5, '午餐/晚餐', ['现炒', '下饭'], 104],
      ['m-8', 'ct-xiyi', '一楼特色窗', '黄金脆皮鸡腿拌饭', 12.5, '午餐/晚餐', ['西十二下课首选'], 142],
    ];
    for (const m of menus) {
      db.run(
        `INSERT INTO canteen_menus (id, canteen_id, stall_name, dish_name, price, meal_period, tags_json, likes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [m[0], m[1], m[2], m[3], m[4], m[5], JSON.stringify(m[6]), m[7]]
      );
    }

    // 10. 校园卡、水电、校内小白校车、空教室、洗衣房
    for (const uid of ['u-student', 'u-clublead', 'u-advisor', 'u-admin']) {
      db.run(`INSERT INTO campus_cards (user_id, card_no, balance, status) VALUES (?, ?, ?, '正常')`, [
        uid,
        `1037${uid.slice(-4).toUpperCase()}88`,
        uid === 'u-student' ? 168.4 : 245.0,
      ]);
      db.run(
        `INSERT INTO dorm_utilities (user_id, dorm_building, room_no, electricity_kwh, water_ton, balance_yuan, daily_avg_kwh)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [uid, uid === 'u-clublead' ? '沁苑西12栋' : '韵苑23栋', '412', 42.6, 8.4, 24.8, 5.2]
      );
    }

    const txns = [
      ['tx-1', 'u-student', '百景园餐厅二楼', '餐饮消费', -15.5, 168.4],
      ['tx-2', 'u-student', '韵苑一楼过早热干面', '餐饮消费', -6.5, 183.9],
      ['tx-3', 'u-student', '校内小白（东九→南大门）', '校内交通', -1.0, 190.4],
      ['tx-4', 'u-student', '东九楼自助打印终端', '学习文印', -3.2, 191.4],
      ['tx-5', 'u-student', '校园卡在线充值', '账户充值', 100.0, 194.6],
    ];
    for (const t of txns) {
      db.run(
        `INSERT INTO card_transactions (id, user_id, merchant, category, amount, balance_after) VALUES (?, ?, ?, ?, ?, ?)`,
        t
      );
    }

    const shuttles = [
      ['sh-1', '校内小白 1 路（韵苑-南大门快线）', ['韵苑公寓', '绝望坡北口', '东十二', '东九南门', '启明学院', '南一楼', '南大门'], '07:00', '22:00', 6, '1元 / 校园卡', '高频运行'],
      ['sh-2', '校内小白 2 路（紫菘-西十二-南大门）', ['紫菘公寓', '西一食堂', '西十二教学楼', '青年园', '南大门'], '07:00', '21:30', 8, '1元 / 校园卡', '正常运行'],
      ['sh-3', '教学区跨区直达线（东九 ↔ 西十二）', ['东九教学楼', '计算机学院', '图书馆主馆', '老图书馆', '西十二教学楼'], '07:30', '20:30', 10, '1元 / 校园卡', '课间加密'],
      ['sh-4', '同济医学院通勤班车', ['南大门发车点', '光谷广场', '同济医学院校门'], '07:10', '20:00', 30, '师生预约免费', '正常运行'],
    ];
    for (const s of shuttles) {
      db.run(
        `INSERT INTO shuttle_routes (id, name, stops_json, first_bus, last_bus, interval_minutes, fare, active_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [s[0], s[1], JSON.stringify(s[2]), s[3], s[4], s[5], s[6], s[7]]
      );
    }

    const emptyRooms = [
      ['ec-1', 'east-9', '东九教学楼', 'D204', 120, 1, 1, [3, 4, 7, 8, 9, 10]],
      ['ec-2', 'east-9', '东九教学楼', 'C308', 90, 1, 1, [1, 2, 5, 6, 9, 10]],
      ['ec-3', 'west-12', '西十二教学楼', 'N306', 150, 1, 1, [1, 2, 7, 8, 11, 12]],
      ['ec-4', 'west-12', '西十二教学楼', 'S212', 80, 1, 0, [3, 4, 5, 6, 9, 10]],
      ['ec-5', 'east-12', '东十二教学楼', '305', 100, 1, 1, [1, 2, 3, 4, 7, 8]],
      ['ec-6', 'south-1', '南一楼', '108', 60, 1, 1, [5, 6, 9, 10, 11, 12]],
    ];
    for (const ec of emptyRooms) {
      db.run(
        `INSERT INTO empty_classrooms (id, building_id, building_name, room_code, seats, has_ac, has_outlets, free_slots_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [ec[0], ec[1], ec[2], ec[3], ec[4], ec[5], ec[6], JSON.stringify(ec[7])]
      );
    }

    const laundry = [
      ['lm-1', '韵苑', '韵苑23栋1F', '01号滚筒', '空闲', 0],
      ['lm-2', '韵苑', '韵苑23栋1F', '02号滚筒', '运行中', 18],
      ['lm-3', '韵苑', '韵苑23栋1F', '03号烘干机', '空闲', 0],
      ['lm-4', '沁苑', '沁苑西12栋', '01号滚筒', '运行中', 9],
      ['lm-5', '紫菘', '紫菘8栋1F', '01号滚筒', '空闲', 0],
    ];
    for (const l of laundry) {
      db.run(`INSERT INTO laundry_machines (id, dorm_area, building, machine_no, status, remaining_minutes) VALUES (?, ?, ?, ?, ?, ?)`, l);
    }

    // 11. 喻园匿名树洞（严格演示 anonHash 与楼层匿名代号隔离）
    const anonStudent = deriveAnonHash('u-student');
    const anonClubLead = deriveAnonHash('u-clublead');
    const anonAdvisor = deriveAnonHash('u-advisor');

    const posts: Array<[string, string, number, string, string, number]> = [
      [anonStudent, '匿名洞主', 1, '美食测评', '今日实测百景园二楼瓦罐汤 + 麻辣香锅组合，11:45 去刚好不用排大队！顺便问问大家东一食堂牛肉粉和韵苑热干面谁是华科过早之王？', 47],
      [anonClubLead, '匿名洞主', 1, '喻园日常', '刚骑车从东九爬绝望坡回韵苑，腿已经不是自己的了……顺手安利一下 HustLife 地图的「无障碍/平缓模式」，原来绕东十二东侧绿道居然真的不爬陡坡！', 83],
      [anonStudent, '匿名洞主', 1, '学习科研', '救命！周一 1-2 节在东九 D302 上软件工程，3-4 节居然在西十二 N204 上操作系统！刚才系统直接弹红字「跨区奔袭高危预警」，有没有同路搭子拼车/一起骑车冲？', 64],
      [anonAdvisor, '匿名洞主', 1, '喻园日常', '傍晚五点半的醉晚亭和青年园真的绝美，梧桐树影洒在湖面上，不愧是 1037 森林大学！大家期末复习累了记得出来吹吹风。', 92],
      [anonClubLead, '小小（实名）', 0, '组队招募', '《软件工程》课程设计 & 秋季 HackDay 招募 1 名对 UI 动效/小程序感兴趣的华科小伙伴，技术栈 TypeScript + React + Hono，氛围超好，欢迎私信或评论区冒泡！', 31],
    ];

    posts.forEach((p, idx) => {
      const postId = 103701 + idx;
      db.run(
        `INSERT INTO treehole_posts (id, anon_hash, author_display, is_anonymous, tag, content, likes, comment_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
        [postId, p[0], p[1], p[2], p[3], p[4], p[5]]
      );
    });

    const seedComments: Array<[string, number, string, string]> = [
      ['cmt-1', 103701, anonClubLead, '投韵苑一楼热干面 + 蛋酒一票！六块五吃到撑，华科性价比天花板。'],
      ['cmt-2', 103701, anonStudent, '哈哈谢谢推荐，明早下课就冲韵苑过早！'],
      ['cmt-3', 103702, anonStudent, '实测绕东侧绿道虽然多 300 米，但骑车完全不用下车推，绝望坡终于被算法制裁了！'],
      ['cmt-4', 103703, anonClubLead, '经典东九到西十二“铁人三项”！建议提前在东九门口停一辆好骑的山地车，8 分钟能到。'],
    ];
    for (const c of seedComments) {
      const postRow = db.queryOne<{ anon_hash: string }>(`SELECT anon_hash FROM treehole_posts WHERE id = ?`, [c[1]]);
      const alias = derivePostAlias(c[1], c[2], postRow?.anon_hash ?? '');
      db.run(
        `INSERT INTO treehole_comments (id, post_id, anon_hash, alias, content) VALUES (?, ?, ?, ?, ?)`,
        [c[0], c[1], c[2], alias, c[3]]
      );
      db.run(`UPDATE treehole_posts SET comment_count = comment_count + 1 WHERE id = ?`, [c[1]]);
    }

    // 12. 课程小组匿名互评（借鉴 NUS TEAMMATES）
    db.run(
      `INSERT INTO peer_eval_sessions (id, creator_id, course_name, team_name, members_json, due_at, status)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN')`,
      ['pe-se-01', 'u-advisor', 'CS301 软件工程', 'HustLife 项目组', JSON.stringify(['华华', '小小', '科科']), `${in5Days}T23:59:00`]
    );

    // 13. 校园二手市场、失物招领、跑腿任务与初始聊天
    const marketItems = [
      ['mk-1', 'u-clublead', '小小', '捷安特 ATX 校园代步山地车（东九↔西十二神器）', '刹车灵敏、变速顺滑，加装后货架与密码锁，骑绝望坡轻轻松松，毕业季低价出给学弟学妹，沁苑/百景园可看车试骑。', 480, 1299, '代步骑行', '沁苑', '九成新', 'AVAILABLE', 128],
      ['mk-2', 'u-student', '华华', '同济第七版《高等数学》上下册 + 华科历年期末真题手写笔记', '重点勾画清晰，附带完整微积分错题整理与华科期中期末模拟卷，非常适合大一新生。', 28, 96, '教材资料', '韵苑', '九五新', 'AVAILABLE', 94],
      ['mk-3', 'u-clublead', '小小', '2027 计算机 408 考研王道四件套（数据结构/计组/OS/计网）', '几乎全新，仅有少量铅笔标注，韵苑或计算机学院东五楼自提。', 75, 220, '教材资料', '东九/主区', '九五新', 'AVAILABLE', 76],
      ['mk-4', 'u-admin', '科科', '罗技静音无线机械键盘 + 支架（宿舍夜间写代码不扰民）', '红轴轻音手感极佳，支持蓝牙/2.4G 双模切换，自习室和宿舍都很安静。', 185, 399, '数码电子', '东九/主区', '九成新', 'AVAILABLE', 63],
      ['mk-5', 'u-student', '华华', '索尼 WH-1000XM4 头戴主动降噪耳机（主图学习神器）', '续航强劲、降噪顶级，在东九自习或图书馆戴上瞬间安静，附原装收纳包。', 790, 1699, '数码电子', '韵苑', '九成新', 'AVAILABLE', 112],
    ];
    for (const item of marketItems) {
      db.run(
        `INSERT INTO market_items (id, seller_id, seller_name, title, description, price, original_price, category, campus_zone, condition, status, views)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        item
      );
    }

    const lostFound = [
      ['lf-1', 'u-clublead', '小小', 'found', '东九教学楼 C102 讲台旁捡到一张校园卡', '卡套是蓝色梧桐叶图案，已暂存东九一楼保安值班室，失主可联系核对学号尾号领取。', '东九教学楼 C102', '东九一楼值班室 / 站内私信', '校园卡', 'OPEN'],
      ['lf-2', 'u-student', '华华', 'lost', '百景园二楼瓦罐窗口附近遗落一把深蓝色折叠晴雨伞', '伞柄上有黄色便利贴标记，昨晚 18:30 吃晚饭忘记拿了，拾到必请喝奶茶！', '百景园二楼', '站内私信联系华华', '钥匙/雨伞', 'OPEN'],
    ];
    for (const lf of lostFound) {
      db.run(
        `INSERT INTO lost_found_posts (id, user_id, author_name, type, title, description, location, contact_hint, item_category, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        lf
      );
    }

    const errands = [
      ['er-1', 'u-student', '华华', null, null, '韵苑菜鸟驿站代取中件快递送到东五楼门口', '1 件图书包裹（约 1.5kg），我在东五楼机房做软工实验走不开，取件码接单后私信发你，感谢！', '韵苑菜鸟驿站', '计算机学院（东五楼）大厅', 6, `${today}T21:00:00`, 'OPEN'],
      ['er-2', 'u-clublead', '小小', null, null, '百景园二楼代买一份莲藕排骨瓦罐汤送至主图西门', '写代码太投入来不及排队了，餐费实报实销 + 8 元跑腿费。', '百景园二楼', '图书馆主馆西门', 8, `${today}T19:30:00`, 'OPEN'],
    ];
    for (const er of errands) {
      db.run(
        `INSERT INTO errand_tasks (id, requester_id, requester_name, runner_id, runner_name, title, description, pickup_location, dropoff_location, reward, deadline_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        er
      );
    }

    db.run(
      `INSERT INTO chat_messages (id, sender_id, sender_name, receiver_id, context_type, context_id, content)
       VALUES (?, ?, ?, ?, 'market', 'mk-1', ?)`,
      ['msg-1', 'u-student', '华华', 'u-clublead', '你好！这辆捷安特山地车还在吗？今天下午下课可以去沁苑看看车吗？']
    );
    db.run(
      `INSERT INTO chat_messages (id, sender_id, sender_name, receiver_id, context_type, context_id, content)
       VALUES (?, ?, ?, ?, 'market', 'mk-1', ?)`,
      ['msg-2', 'u-clublead', '小小', 'u-student', '在的！下午 17:30 我刚好在百景园门口，可以直接试骑一圈，东九到西十二特别好骑~']
    );

    // 14. 华中大明星社团与校园活动（借鉴 Penn Clubs）
    const clubs = [
      ['club-unique', '联创团队', 'Unique Studio', '科技创新', '华中大极具影响力的学生互联网极客与产品研发团队', '扎根启明学院，孵化了众多明星互联网产品与开源项目，每年举办 Unique Hackday 黑客马拉松，设有 Web、AI、Android、iOS、设计、产品等组别。', 'u-clublead', ['Web组', 'AI算法组', '设计组', '产品组', '移动端组'], 96, 1, '#004C97'],
      ['club-bingyan', '冰岩作坊', 'Bingyan Studio', '科技创新', '华中大老牌学生互联网产品实验室，服务数万校内师生', '专注校园生态产品与工程实践，覆盖前端、后端、视觉设计、产品运营等方向，技术分享氛围浓厚。', 'u-clublead', ['前端研发', '后端研发', '视觉设计', '产品运营'], 112, 1, '#0284C7'],
      ['club-dian', 'Dian 团队', 'Dian Group', '工程实战', '“基于导师制的本科生人才孵化站”，真实工业级项目历练', '深耕分布式系统、嵌入式、AI 与企业级软件研发，注重软工规范与工程质量培养。', 'u-advisor', ['系统软件组', '嵌入式组', 'AI工程组'], 140, 1, '#1E7E5A'],
      ['club-music', '喻家山森林音乐社', 'HUST Forest Music', '文体艺术', '在 1037 森林大学里把热爱唱给喻家山听', '承办华中大森林音乐节、草坪弹唱会与乐队专场，欢迎吉他、键盘、主唱、混音与摄影同好加入。', 'u-student', ['乐队演出部', '声乐部', '舞台策划部'], 185, 1, '#D97706'],
      ['club-photo', '华中大光影摄影协会', 'HUST Lens', '文体艺术', '定格醉晚亭荷风、青年园秋叶与南大门晨光', '定期组织校内扫街、暗房胶片体验、星空摄影与后期修图分享课。', 'u-advisor', ['纪实摄影组', '风光人像组', '后期剪辑组'], 132, 1, '#7C3AED'],
    ];
    for (const c of clubs) {
      db.run(
        `INSERT INTO clubs (id, name, english_name, category, tagline, description, lead_user_id, departments_json, member_count, recruiting, badge_color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [c[0], c[1], c[2], c[3], c[4], c[5], c[6], JSON.stringify(c[7]), c[8], c[9], c[10]]
      );
    }

    db.run(
      `INSERT INTO club_applications (id, club_id, user_id, applicant_name, applicant_major, department, intro, portfolio_url, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'INTERVIEWING')`,
      ['app-seed-1', 'club-unique', 'u-student', '华华', '计算机科学与技术', 'Web组', '热爱全栈 TypeScript 与软件架构设计，正在和队友一起构建 HustLife 一站式华科校园生活平台，希望加入 Web 组共同打磨开源产品！', '', ]
    );

    const events = [
      ['ev-hackday', 'club-unique', '联创团队', '2026 华中大 Unique HackDay 36小时黑客马拉松', '汇聚全国高校极客，在启明学院亮胜楼用 36 小时把疯狂创意变为可运行产品！现场提供夜宵、周边与大厂导师指导。', '启明学院亮胜楼大厅', `${in2Days}T09:00:00`, `${in2Days}T21:00:00`, 160, 124, '科创竞赛', 'HACK1037'],
      ['ev-forest-music', 'club-music', '喻家山森林音乐社', '“梧桐秋声” 华中大森林草坪音乐节', '青年园与光谷体育馆外广场联动演出，十支校园原创乐队接力开唱，凭 HustLife 电子核销码免费领荧光手环。', '光谷体育馆南广场', `${in5Days}T18:30:00`, `${in5Days}T21:30:00`, 500, 386, '文体音乐', 'FOREST26'],
      ['ev-se-salon', 'club-bingyan', '冰岩作坊', '软件工程 3.0：AI 时代的全栈架构与可观测性沙龙', SALON_DESCRIPTION, '东九教学楼 D101 报告厅', `${tomorrow}T19:00:00`, `${tomorrow}T21:00:00`, 120, 78, '技术沙龙', 'BY2026'],
    ];
    for (const ev of events) {
      db.run(
        `INSERT INTO campus_events (id, club_id, club_name, title, description, location, start_at, end_at, capacity, registered_count, category, check_in_secret)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ev
      );
    }

    db.run(
      `INSERT INTO event_registrations (id, event_id, user_id, checked_in, ticket_code)
       VALUES ('reg-seed-1', 'ev-se-salon', 'u-student', 0, 'HUST-EV-8801')`
    );

    // 15. 欢迎通知
    db.run(
      `INSERT INTO notifications (id, user_id, title, body, category, link)
       VALUES ('notif-welcome', 'u-student', '欢迎来到 HustLife（华中大·校脉）', '已为你同步本学期课表、韵苑电费、百景园实时拥挤度与 1 条「东九→西十二」跨区奔袭提醒！', 'system', '/academic')`
    );
  });

  return { seeded: true };
}

// 支持 `npm run seed` 单独命令行执行
if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  const res = seedDatabase(getDb(), false);
  console.log('[HustLife Seed]', res);
}
