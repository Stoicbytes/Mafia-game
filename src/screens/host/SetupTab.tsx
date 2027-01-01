/**
 * Host dashboard, Setup tab: room code, the lobby list, and every rule.
 * Each change is saved straight away with backend.updateSettings().
 *
 * Starting a game is two steps:
 *   1. Deal roles   -> everyone gets a card (host sees them all here)
 *   2. Start night 1
 * Between the two, the host can Reshuffle as often as they like.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { backend } from '../../game/backend';
import { roleSummary, setupProblems, suggestedMafia } from '../../game/rules';
import type { GameSettings, Role, RoomState } from '../../game/types';
import { useAllRoles } from '../../game/useRoom';
import { Avatar, Body, CartoonButton, Card, Chip, ErrorText, SettingRow, Stepper, Title, Toggle } from '../../ui/components';
import { colors, ROLE_INFO } from '../../ui/theme';
import { RoleArt } from '../../ui/RoleArt';
import { QrCode, joinUrl } from '../../ui/QrCode';

const ALL_ROLES: Role[] = ['mafia', 'doctor', 'police', 'villager'];

export function SetupTab({ room }: { room: RoomState }) {
  const [error, setError] = useState<string | null>(null);
  const s = room.settings;
  const joined = room.players.length;
  const problems = setupProblems(s, joined);
  const url = joinUrl(room.code); // what the QR code opens
  const dealt = room.status === 'dealt';
  const roles = useAllRoles(room.code, room); // filled in once roles are dealt
  const [picking, setPicking] = useState<string | null>(null); // player whose role the host is changing

  // Helper: run a backend call and show any error on screen.
  const run = (fn: () => Promise<unknown>) => fn().then(() => setError(null)).catch((e: Error) => setError(e.message));
  const change = (patch: Partial<GameSettings>) => run(() => backend.updateSettings(room.code, { ...s, ...patch }));

  return (
    <View style={{ gap: 16 }}>
      {/* ---------- Roles dealt: check, reshuffle or start ---------- */}
      {dealt && (
        <Card color={colors.panelLight} style={{ gap: 12, borderColor: colors.yellow }}>
          <Title size={24} color={colors.yellow}>Roles dealt!</Title>
          <Body size={14} color={colors.muted}>
            Only you see this list. Players already see their own card. Reshuffle as many times as you like.
          </Body>
          <Body size={14} color={colors.muted}>Tap a player to give them a role yourself.</Body>
          <View style={styles.dealGrid}>
            {room.players.map((p) => {
              const role = roles[p.id];
              const open = picking === p.id;
              return (
                <View key={p.id} style={[styles.dealRow, open && { borderColor: colors.yellow }]}>
                  <Pressable onPress={() => setPicking(open ? null : p.id)} style={styles.dealRowTop} accessibilityLabel={`Change ${p.name}'s role`}>
                    {role ? <RoleArt role={role} size={34} /> : <Avatar name={p.name} />}
                    <Body style={{ flex: 1 }} numberOfLines={1}>{p.name}</Body>
                    {role && <Chip label={ROLE_INFO[role].name} color={ROLE_INFO[role].color} textColor={colors.ink} />}
                  </Pressable>
                  {open && (
                    <View style={styles.rolePicker}>
                      {ALL_ROLES.map((r) => (
                        <Pressable
                          key={r}
                          accessibilityRole="button"
                          accessibilityLabel={`Make ${p.name} ${ROLE_INFO[r].name}`}
                          onPress={() => {
                            setPicking(null);
                            run(() => backend.setRole(room.code, p.id, r));
                          }}
                          style={[styles.roleOption, { backgroundColor: ROLE_INFO[r].color }, r === role && styles.roleOptionOn]}
                        >
                          <Body size={13} color={colors.ink}>{ROLE_INFO[r].name}</Body>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
          <ErrorText message={error} />
          <View style={styles.dealButtons}>
            <CartoonButton label="Reshuffle" kind="plain" onPress={() => run(() => backend.dealRoles(room.code))} style={{ flexGrow: 1 }} />
            <CartoonButton label="Start night 1" kind="night" onPress={() => run(() => backend.startGame(room.code))} style={{ flexGrow: 1 }} />
          </View>
          <CartoonButton small kind="plain" label="Undo deal (back to lobby)" onPress={() => run(() => backend.backToLobby(room.code))} />
        </Card>
      )}

      <View style={styles.columns}>
        {/* ---------- Room code + lobby ---------- */}
        <Card style={[styles.col, { gap: 12 }]}>
          <Body color={colors.muted}>Room code</Body>
          <View style={styles.codeBox}>
            <Title size={64} color={colors.ink} style={{ letterSpacing: 10, textShadowColor: 'transparent' }}>{room.code}</Title>
          </View>
          {url ? (
            <View style={styles.qrBox}>
              <QrCode value={url} size={200} />
              <Body color={colors.ink} size={14} style={{ textAlign: 'center' }}>Scan with the phone camera to join</Body>
            </View>
          ) : null}
          <Body color={colors.muted} size={14}>Or open the app, tap Join room and type the code.</Body>

          <View style={styles.lobbyHead}>
            <Title size={22}>Lobby</Title>
            <Chip label={`${joined} / ${s.playersToday} joined`} color={joined === s.playersToday ? colors.green : colors.yellow} textColor={colors.ink} />
          </View>
          {room.players.length === 0 && <Body color={colors.muted}>Nobody yet. Waiting for players...</Body>}
          {room.players.map((p) => (
            <View key={p.id} style={styles.lobbyRow}>
              <Avatar name={p.name} />
              <Body style={{ flex: 1 }}>{p.name}</Body>
              <Pressable accessibilityLabel={`Remove ${p.name}`} onPress={() => run(() => backend.removePlayer(room.code, p.id))} style={styles.remove}>
                <Body color="#fff">✕</Body>
              </Pressable>
            </View>
          ))}
          {backend.addDemoPlayers && (
            <CartoonButton
              small
              kind="plain"
              label={`+ Add demo players`}
              onPress={() => run(() => backend.addDemoPlayers!(room.code, Math.max(1, s.playersToday - joined)))}
            />
          )}
        </Card>

        {/* ---------- Rules ---------- */}
        <Card style={[styles.col, { gap: 4 }]}>
          <Title size={22}>Today's game</Title>
          <SettingRow label="Players today" hint="Changes every day, so set it fresh">
            <Stepper value={s.playersToday} min={4} max={30} onChange={(v) => change({ playersToday: v })} />
          </SettingRow>
          <SettingRow label="Mafia" hint={`Suggested for ${s.playersToday}: ${suggestedMafia(s.playersToday)}`}>
            <Stepper value={s.mafiaCount} min={1} max={10} onChange={(v) => change({ mafiaCount: v })} />
          </SettingRow>
          <SettingRow label="Doctor" hint="Saves one person each night">
            <View style={styles.inline}>
              {s.doctorOn && <Stepper value={s.doctorCount} min={1} max={3} onChange={(v) => change({ doctorCount: v })} />}
              <Toggle value={s.doctorOn} onChange={(v) => change({ doctorOn: v })} />
            </View>
          </SettingRow>
          <SettingRow label="Police" hint="Checks one person each night">
            <View style={styles.inline}>
              {s.policeOn && <Stepper value={s.policeCount} min={1} max={3} onChange={(v) => change({ policeCount: v })} />}
              <Toggle value={s.policeOn} onChange={(v) => change({ policeOn: v })} />
            </View>
          </SettingRow>
          <SettingRow label="Show role when someone is out">
            <Toggle value={s.revealRoleOnOut} onChange={(v) => change({ revealRoleOnOut: v })} />
          </SettingRow>
          <SettingRow label="Voting" hint="The team votes out loud; you tap who is out. In-app voting comes in a later phase.">
            <Chip label="Out loud" color={colors.yellow} textColor={colors.ink} />
          </SettingRow>
          <SettingRow label="Timers" hint="Off by default. Turn on if you want a countdown.">
            <Toggle value={s.timersOn} onChange={(v) => change({ timersOn: v })} />
          </SettingRow>
          {s.timersOn && (
            <>
              <SettingRow label="Night length">
                <Stepper value={s.nightSeconds} min={15} max={300} step={15} suffix="s" onChange={(v) => change({ nightSeconds: v })} />
              </SettingRow>
              <SettingRow label="Day length">
                <Stepper value={s.daySeconds} min={30} max={900} step={30} suffix="s" onChange={(v) => change({ daySeconds: v })} />
              </SettingRow>
            </>
          )}
        </Card>
      </View>

      {/* ---------- Summary + Start ---------- */}
      <Card color={colors.panelLight} style={{ gap: 10 }}>
        <Title size={22} color={colors.yellow}>{roleSummary(s, s.playersToday)}</Title>
        {problems.map((p) => (
          <Body key={p} color={colors.red} size={14}>• {p}</Body>
        ))}
        {dealt ? (
          <Body size={14} color={colors.muted}>Changing a rule or removing a player throws the deal away, so you can deal again.</Body>
        ) : (
          <>
            <ErrorText message={error} />
            <CartoonButton label="Deal roles" disabled={problems.length > 0} onPress={() => run(() => backend.dealRoles(room.code))} />
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  col: { flexGrow: 1, flexBasis: 340 },
  codeBox: { backgroundColor: colors.yellow, borderWidth: 3, borderColor: colors.ink, borderRadius: 20, alignItems: 'center', paddingVertical: 8 },
  qrBox: { alignSelf: 'center', alignItems: 'center', gap: 6, backgroundColor: '#fff', padding: 12, borderRadius: 20, borderWidth: 3, borderColor: colors.ink },
  lobbyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  lobbyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  remove: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.red, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dealGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dealRow: { flexGrow: 1, flexBasis: 200, gap: 8, backgroundColor: colors.panel, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, padding: 8 },
  dealRowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rolePicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  roleOption: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, minHeight: 40, justifyContent: 'center' },
  roleOptionOn: { borderWidth: 4 },
  dealButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
});
