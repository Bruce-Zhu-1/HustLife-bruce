import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, MapPin, GraduationCap, Shield, UserCheck, Users } from 'lucide-react';
import './postcard.css';
import type { UserRole } from '@hustlife/shared';
import { useAuth } from '../../store/AuthContext';
import { HustEmblem } from '../../components/HustEmblem';
import { HistoryHall } from '../../components/HistoryHall';

const DEMO_ROLES: Array<{ role: UserRole; title: string; name: string; desc: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }> = [
  { role: 'student', title: '本科生', name: '演示学生', desc: '排课、自习、树洞与集市', icon: GraduationCap },
  { role: 'club_lead', title: '社团演示账号', name: '社团负责人', desc: '招新审批与活动发布', icon: Users },
  { role: 'advisor', title: '岗位演示账号', name: '辅导员', desc: '内容审核与小组互评', icon: UserCheck },
  { role: 'admin', title: '管理演示账号', name: '系统管理员', desc: '全部权限与系统运维', icon: Shield },
];

export const LoginView: React.FC = () => {
  const { loginWithPassword, registerAccount, switchRoleSso, notify } = useAuth();
  const [tab, setTab] = useState<'sso' | 'login' | 'register'>('sso');
  const [studentId, setStudentId] = useState('U000000001');
  const [password, setPassword] = useState('hust1037');
  const [reg, setReg] = useState({
    studentId: '',
    name: '',
    email: '',
    college: '计算机科学与技术学院',
    major: '',
    dormArea: '韵苑',
    password: '',
  });
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="museum-login">
      <header className="museum-bar">
        <div className="museum-brand"><HustEmblem size={34} /><b>HustLife</b><span>华中大 · 校脉</span></div>
        <a href="/docs" target="_blank" rel="noreferrer">开发者文档 <ArrowUpRight size={15} /></a>
      </header>

      <main className="museum-layout">
        <div className="museum-backdrop" aria-hidden="true"><HistoryHall /></div>
        <figure className="museum-postcard">
          <div className="museum-print">
            <div className="museum-title">
              <span lang="en">HUST HISTORY MUSEUM</span>
              <h2>校史馆</h2>
            </div>
          </div>
          <figcaption><MapPin size={15} />华中科技大学校史馆 · 珞喻路 1037 号</figcaption>
        </figure>

        <section className="museum-entry" aria-labelledby="entry-title">
          <h1 id="entry-title">欢迎来喻园</h1>
          <p className="museum-intro">从这里进入你的华中大校园生活。</p>
          <div className="museum-tabs" aria-label="登录方式">
            {([
              ['sso', '一键体验'], ['login', '学号登录'], ['register', '注册'],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          {tab === 'sso' && (
            <div className="museum-roles">
              <p>选择一个身份，免密体验</p>
              {DEMO_ROLES.map(({ role, title, name, desc, icon: Icon }) => (
                <button key={role} className="museum-role" disabled={busy} onClick={() => run(() => switchRoleSso(role))}>
                  <span className="museum-role-icon"><Icon className="size-5" strokeWidth={1.6} /></span>
                  <span className="museum-role-text"><strong>{name}</strong><small>{title}</small><span>{desc}</span></span>
                  <ArrowRight size={16} className="museum-arrow" />
                </button>
              ))}
            </div>
          )}

              {tab === 'login' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => loginWithPassword(studentId, password));
                  }}
                  className="mt-6 space-y-4"
                >
                  <label className="block">
                    <span className="block text-[12.5px] text-[var(--text-muted)] mb-1.5">学号或邮箱</span>
                    <input className="hust-input w-full" value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="U000000001" required />
                  </label>
                  <label className="block">
                    <span className="block text-[12.5px] text-[var(--text-muted)] mb-1.5">密码 <span className="opacity-60">· 演示密码 hust1037</span></span>
                    <input type="password" className="hust-input w-full" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  </label>
                  <button type="submit" disabled={busy} className="hust-btn-primary w-full py-3 text-[14px] cursor-pointer">
                    {busy ? '正在进入…' : '进入 HustLife'}
                    {!busy && <ArrowRight className="h-4 w-4" />}
                  </button>
                </form>
              )}

              {tab === 'register' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => registerAccount(reg));
                  }}
                  className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                >
                  {[
                    { k: 'studentId', label: '学号', ph: 'U2024xxxxx' },
                    { k: 'name', label: '姓名', ph: '你的姓名' },
                    { k: 'email', label: '邮箱', ph: 'name@hust.edu.cn', type: 'email' },
                    { k: 'college', label: '学院', ph: '' },
                    { k: 'major', label: '专业班级', ph: '请输入专业班级' },
                  ].map((f) => (
                    <label key={f.k} className="block">
                      <span className="block text-[12.5px] text-[var(--text-muted)] mb-1.5">{f.label}</span>
                      <input
                        type={f.type ?? 'text'}
                        className="hust-input w-full"
                        value={reg[f.k as keyof typeof reg]}
                        onChange={(e) => setReg({ ...reg, [f.k]: e.target.value })}
                        placeholder={f.ph}
                        required
                      />
                    </label>
                  ))}
                  <label className="block">
                    <span className="block text-[12.5px] text-[var(--text-muted)] mb-1.5">宿舍片区</span>
                    <select className="hust-input w-full" value={reg.dormArea} onChange={(e) => setReg({ ...reg, dormArea: e.target.value })}>
                      <option value="韵苑">韵苑学生公寓</option>
                      <option value="沁苑">沁苑学生公寓</option>
                      <option value="紫菘">紫菘学生公寓</option>
                      <option value="西区">西区宿舍</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-[12.5px] text-[var(--text-muted)] mb-1.5">密码 <span className="opacity-60">· 至少 6 位</span></span>
                    <input type="password" className="hust-input w-full" value={reg.password} onChange={(e) => setReg({ ...reg, password: e.target.value })} required />
                  </label>
                  <div className="sm:col-span-2 pt-1">
                    <button type="submit" disabled={busy} className="hust-btn-primary w-full py-3 text-[14px] cursor-pointer">
                      {busy ? '正在创建…' : '创建账号并进入'}
                    </button>
                  </div>
                </form>
              )}
        </section>
      </main>
      <footer className="museum-footer">
        <span>明德厚学，求是创新。</span>
      </footer>
    </div>
  );
};
