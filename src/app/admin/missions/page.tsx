import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin/session";
import { adminMissionStats } from "@/lib/db/rpc";
import { serverEnv } from "@/lib/env";
import { getMission } from "@/game/missions/definitions";
import { resetPlayerMission, updateMission } from "../actions";
import { Badge, Card, ConfirmButtonForm, Loading, Stat } from "../parts";

export default function MissionsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Missions />
    </Suspense>
  );
}

const minutes = (s: number | null) => (s === null ? "—" : s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);

async function Missions() {
  await requireAdmin();
  const stats = await adminMissionStats(serverEnv().SHIP_ID);
  return (
    <div className="space-y-6">
      {stats.map((m) => {
        const def = getMission(m.id);
        const rate = m.accepted ? Math.round((m.completed / m.accepted) * 100) : 0;
        const xp = Number(m.configuration.xp ?? 0);
        const gold = Number(m.configuration.gold ?? 0);
        const stuck = Object.entries(m.in_progress_by_objective).sort((a, b) => b[1] - a[1]);
        return (
          <Card key={m.id} title={`${m.title} (${m.id})`}>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge tone={m.is_active ? "green" : "red"}>{m.is_active ? "Active" : "Switched off"}</Badge>
              <span className="text-xs text-slate-500">Switched off missions can&apos;t be started; players already on them can finish.</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Accepted" value={m.accepted} />
              <Stat label="Completed" value={m.completed} />
              <Stat label="Completion rate" value={`${rate}%`} />
              <Stat label="Average time" value={minutes(m.avg_seconds)} />
            </div>
            <h3 className="mb-2 mt-5 text-sm font-semibold">Where players are right now</h3>
            {stuck.length === 0 ? (
              <p className="text-sm text-slate-500">Nobody is part-way through.</p>
            ) : (
              <table className="w-full max-w-lg text-left text-sm">
                <tbody>
                  {stuck.map(([objective, n]) => (
                    <tr key={objective} className="border-t border-slate-100">
                      <td className="py-1 pr-3">{def?.objectives.find((o) => o.id === objective)?.title ?? objective}</td>
                      <td className="py-1 text-right font-medium">{n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <form action={updateMission} className="mt-5 flex flex-wrap items-end gap-3">
              <input type="hidden" name="missionId" value={m.id} />
              <label className="text-sm">
                <span className="block text-xs text-slate-500">Status</span>
                <select name="active" defaultValue={m.is_active ? "on" : "off"} className="rounded border border-slate-300 px-2 py-1.5">
                  <option value="on">Active</option>
                  <option value="off">Switched off</option>
                </select>
              </label>
              <label className="text-sm">
                <span className="block text-xs text-slate-500">XP reward</span>
                <input name="xp" type="number" min={0} max={100000} defaultValue={xp} className="w-28 rounded border border-slate-300 px-2 py-1.5" />
              </label>
              <label className="text-sm">
                <span className="block text-xs text-slate-500">Gold reward</span>
                <input name="gold" type="number" min={0} max={100000} defaultValue={gold} className="w-28 rounded border border-slate-300 px-2 py-1.5" />
              </label>
              <ConfirmButtonForm tone="neutral" message="Save these mission settings? New rewards apply to players who finish from now on.">
                Save
              </ConfirmButtonForm>
            </form>
            <form action={resetPlayerMission} className="mt-5 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
              <input type="hidden" name="missionId" value={m.id} />
              <label className="text-sm">
                <span className="block text-xs text-slate-500">Reset this mission for one player (support or testing)</span>
                <input name="username" placeholder="exact username" autoComplete="off" className="w-56 rounded border border-slate-300 px-2 py-1.5" />
              </label>
              <ConfirmButtonForm message="Reset this player's mission? Their progress and mission items are cleared. Rewards already paid stay and are never paid twice.">
                Reset mission
              </ConfirmButtonForm>
            </form>
          </Card>
        );
      })}
    </div>
  );
}
