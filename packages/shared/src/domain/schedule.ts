import type { ScheduleSlot } from '../schemas/index.js';

/**
 * 位掩码工具：将周次数组（1..20）编码为 32 位整型掩码，支持单双周/跳跃周 O(1) 冲突判定
 */
export function weeksToMask(weeks: number[]): number {
  let mask = 0;
  for (const w of weeks) {
    if (w >= 1 && w <= 24) {
      mask |= 1 << (w - 1);
    }
  }
  return mask;
}

export function rangeToWeekMask(startWeek: number, endWeek: number, mode: 'all' | 'odd' | 'even' = 'all'): number {
  const weeks: number[] = [];
  for (let w = startWeek; w <= endWeek; w++) {
    if (mode === 'odd' && w % 2 === 0) continue;
    if (mode === 'even' && w % 2 !== 0) continue;
    weeks.push(w);
  }
  return weeksToMask(weeks);
}

export function maskToWeeks(mask: number): number[] {
  const weeks: number[] = [];
  for (let w = 1; w <= 24; w++) {
    if ((mask & (1 << (w - 1))) !== 0) weeks.push(w);
  }
  return weeks;
}

export function hasWeekOverlap(maskA: number, maskB: number): boolean {
  return (maskA & maskB) !== 0;
}

export interface ScheduleConflict {
  slotA: ScheduleSlot;
  slotB: ScheduleSlot;
  dayOfWeek: number;
  overlapStart: number;
  overlapEnd: number;
  overlapWeeks: number[];
  message: string;
}

/**
 * 排课时间冲突检测引擎（借鉴 NUSMods / UniTime）
 */
export function detectScheduleConflicts(slots: ScheduleSlot[]): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i];
      const b = slots[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      if (!hasWeekOverlap(a.weekMask, b.weekMask)) continue;

      const overlapStart = Math.max(a.startSlot, b.startSlot);
      const overlapEnd = Math.min(a.endSlot, b.endSlot);
      if (overlapStart <= overlapEnd) {
        const overlapWeeks = maskToWeeks(a.weekMask & b.weekMask);
        conflicts.push({
          slotA: a,
          slotB: b,
          dayOfWeek: a.dayOfWeek,
          overlapStart,
          overlapEnd,
          overlapWeeks,
          message: `周${DAY_NAMES[a.dayOfWeek]} 第${overlapStart}-${overlapEnd}节冲突：《${a.courseName}》与《${b.courseName}》（第${overlapWeeks[0]}~${overlapWeeks[overlapWeeks.length - 1]}周）`,
        });
      }
    }
  }
  return conflicts;
}

export interface CrossCampusWarning {
  fromSlot: ScheduleSlot;
  toSlot: ScheduleSlot;
  dayOfWeek: number;
  distanceMeters: number;
  walkMinutes: number;
  severity: 'warning' | 'critical';
  message: string;
}

export const DAY_NAMES: Record<number, string> = {
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  7: '日',
};

/**
 * 华中科技大学特色创新：跨区奔袭预警（例如 东九教学楼 ↔ 西十二教学楼 连堂预警！）
 * 接收任意距离查询函数（与校园地图图论导航模块解耦联动）
 */
export function detectCrossCampusRushWarnings(
  slots: ScheduleSlot[],
  getDistanceMeters: (fromBuildingId: string, toBuildingId: string) => number | null
): CrossCampusWarning[] {
  const warnings: CrossCampusWarning[] = [];
  const byDay = new Map<number, ScheduleSlot[]>();

  for (const s of slots) {
    const arr = byDay.get(s.dayOfWeek) ?? [];
    arr.push(s);
    byDay.set(s.dayOfWeek, arr);
  }

  for (const [day, daySlots] of byDay.entries()) {
    const sorted = [...daySlots].sort((a, b) => a.startSlot - b.startSlot);
    for (let i = 0; i < sorted.length - 1; i++) {
      const prev = sorted[i];
      const next = sorted[i + 1];
      if (!hasWeekOverlap(prev.weekMask, next.weekMask)) continue;
      // 连堂（例如 1-2节 -> 3-4节，或者 5-6节 -> 7-8节，课间 10-20 分钟）
      const slotGap = next.startSlot - prev.endSlot;
      if (slotGap !== 1) continue;
      // 跳过午休 (4->5) 与晚饭 (8->9) 长休息间隔
      if (prev.endSlot === 4 || prev.endSlot === 8) continue;
      if (prev.buildingId === next.buildingId) continue;

      const dist = getDistanceMeters(prev.buildingId, next.buildingId);
      if (dist !== null && dist >= 900) {
        const walkMinutes = Math.ceil(dist / 78); // 正常步行 ~78m/min
        const severity = dist >= 1500 ? 'critical' : 'warning';
        warnings.push({
          fromSlot: prev,
          toSlot: next,
          dayOfWeek: day,
          distanceMeters: Math.round(dist),
          walkMinutes,
          severity,
          message:
            severity === 'critical'
              ? `跨区奔袭高危预警：周${DAY_NAMES[day]}《${prev.courseName}》(${prev.buildingName}) →《${next.courseName}》(${next.buildingName}) 步行约 ${Math.round(dist)}m（约 ${walkMinutes} 分钟），课间来不及步行，强烈建议骑车或提前乘校内小白！`
              : `跨楼赶课提醒：周${DAY_NAMES[day]} ${prev.buildingName} → ${next.buildingName} 约 ${Math.round(dist)}m（步行约 ${walkMinutes} 分钟），请注意课间通勤。`,
        });
      }
    }
  }
  return warnings;
}

/**
 * 华中科技大学标准 4.0 加权 GPA 计算器
 */
export interface GradeItem {
  courseName: string;
  credits: number;
  score: number; // 0-100
  semester: string;
}

export function scoreToGradePoint(score: number): number {
  if (score >= 90) return 4.0;
  if (score >= 85) return 3.7;
  if (score >= 82) return 3.3;
  if (score >= 78) return 3.0;
  if (score >= 75) return 2.7;
  if (score >= 72) return 2.3;
  if (score >= 68) return 2.0;
  if (score >= 64) return 1.5;
  if (score >= 60) return 1.0;
  return 0.0;
}

export function calculateGPA(grades: GradeItem[]) {
  let totalCredits = 0;
  let weightedPoints = 0;
  let weightedScore = 0;
  const bySemester = new Map<string, { credits: number; points: number; scoreSum: number }>();

  for (const g of grades) {
    const gp = scoreToGradePoint(g.score);
    totalCredits += g.credits;
    weightedPoints += gp * g.credits;
    weightedScore += g.score * g.credits;

    const sem = bySemester.get(g.semester) ?? { credits: 0, points: 0, scoreSum: 0 };
    sem.credits += g.credits;
    sem.points += gp * g.credits;
    sem.scoreSum += g.score * g.credits;
    bySemester.set(g.semester, sem);
  }

  const semesterTrend = Array.from(bySemester.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([semester, stat]) => ({
      semester,
      credits: stat.credits,
      gpa: stat.credits > 0 ? Number((stat.points / stat.credits).toFixed(3)) : 0,
      avgScore: stat.credits > 0 ? Number((stat.scoreSum / stat.credits).toFixed(2)) : 0,
    }));

  return {
    totalCredits,
    gpa: totalCredits > 0 ? Number((weightedPoints / totalCredits).toFixed(3)) : 0,
    weightedAvgScore: totalCredits > 0 ? Number((weightedScore / totalCredits).toFixed(2)) : 0,
    semesterTrend,
  };
}

/**
 * 适配器/策略模式：可插拔教务课表导入器（借鉴 WakeupSchedule & thu-info-lib）
 */
export interface ImportedCourseEntry {
  courseCode: string;
  courseName: string;
  teacher: string;
  dayOfWeek: number;
  startSlot: number;
  endSlot: number;
  weeksText: string;
  weekMask: number;
  buildingName: string;
  roomCode: string;
}

export interface ScheduleImporterAdapter {
  readonly format: 'json' | 'ics' | 'hust_text';
  parse(payload: string): ImportedCourseEntry[];
}

export const jsonScheduleImporter: ScheduleImporterAdapter = {
  format: 'json',
  parse(payload: string): ImportedCourseEntry[] {
    const parsed = JSON.parse(payload);
    const list = Array.isArray(parsed) ? parsed : parsed.courses ?? [];
    return list.map((item: Record<string, unknown>, idx: number) => ({
      courseCode: String(item.courseCode ?? `IMP${100 + idx}`),
      courseName: String(item.courseName ?? '未命名课程'),
      teacher: String(item.teacher ?? '待定教师'),
      dayOfWeek: Math.min(7, Math.max(1, Number(item.dayOfWeek ?? 1))),
      startSlot: Math.min(12, Math.max(1, Number(item.startSlot ?? 1))),
      endSlot: Math.min(12, Math.max(1, Number(item.endSlot ?? 2))),
      weeksText: String(item.weeksText ?? '1-16周'),
      weekMask: Number(item.weekMask ?? rangeToWeekMask(1, 16)),
      buildingName: String(item.buildingName ?? '东九教学楼'),
      roomCode: String(item.roomCode ?? 'D301'),
    }));
  },
};

export const hustTextScheduleImporter: ScheduleImporterAdapter = {
  format: 'hust_text',
  parse(payload: string): ImportedCourseEntry[] {
    // 支持每行格式：课程名 | 教师 | 周一 | 1-2 | 1-16周 | 东九教学楼 | D302
    const lines = payload.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const dayMap: Record<string, number> = { 周一: 1, 周二: 2, 周三: 3, 周四: 4, 周五: 5, 周六: 6, 周日: 7 };
    return lines.map((line, idx) => {
      const parts = line.split(/[|｜,，]/).map((s) => s.trim());
      const [courseName = '导入课程', teacher = '华科教师', dayStr = '周一', slotStr = '1-2', weeksText = '1-16周', buildingName = '东九教学楼', roomCode = 'C201'] = parts;
      const [s1, s2] = slotStr.split('-').map((n) => parseInt(n, 10) || 1);
      const wMatch = weeksText.match(/(\d+)\s*-\s*(\d+)/);
      const wStart = wMatch ? parseInt(wMatch[1], 10) : 1;
      const wEnd = wMatch ? parseInt(wMatch[2], 10) : 16;
      const mode = weeksText.includes('单') ? 'odd' : weeksText.includes('双') ? 'even' : 'all';
      return {
        courseCode: `HUST-IMP-${idx + 1}`,
        courseName,
        teacher,
        dayOfWeek: dayMap[dayStr] ?? (parseInt(dayStr, 10) || 1),
        startSlot: s1,
        endSlot: s2 || s1 + 1,
        weeksText,
        weekMask: rangeToWeekMask(wStart, wEnd, mode),
        buildingName,
        roomCode,
      };
    });
  },
};

export const icsScheduleImporter: ScheduleImporterAdapter = {
  format: 'ics',
  parse(payload: string): ImportedCourseEntry[] {
    const blocks = payload.split('BEGIN:VEVENT').slice(1);
    return blocks.map((block, idx) => {
      const summary = block.match(/SUMMARY:(.+)/)?.[1]?.trim() ?? `ICS课程${idx + 1}`;
      const location = block.match(/LOCATION:(.+)/)?.[1]?.trim() ?? '西十二教学楼 N101';
      const [buildingName, roomCode = '101'] = location.split(/\s+/);
      return {
        courseCode: `ICS-${idx + 1}`,
        courseName: summary,
        teacher: '日历导入',
        dayOfWeek: (idx % 5) + 1,
        startSlot: 3,
        endSlot: 4,
        weeksText: '1-16周',
        weekMask: rangeToWeekMask(1, 16),
        buildingName,
        roomCode,
      };
    });
  },
};

export const SCHEDULE_IMPORTERS: Record<'json' | 'ics' | 'hust_text', ScheduleImporterAdapter> = {
  json: jsonScheduleImporter,
  ics: icsScheduleImporter,
  hust_text: hustTextScheduleImporter,
};
