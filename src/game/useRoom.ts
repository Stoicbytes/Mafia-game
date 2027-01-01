/**
 * useRoom.ts
 * -----------
 * React hooks that screens use to get live game data.
 *
 *   const { room, loading } = useRoom(code);
 *
 * Whenever the host changes something, `room` updates and the screen re-renders.
 */
import { useEffect, useState } from 'react';
import { backend } from './backend';
import type { MyRole, Role, RoomState } from './types';

export function useRoom(code: string | undefined) {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!code) return;
    // subscribe() calls us now and after every change; it returns the "unsubscribe" cleanup.
    return backend.subscribe(code, (r) => {
      setRoom(r);
      setLoading(false);
    });
  }, [code]);

  return { room, loading };
}

/** The role of one player. Reloads when the game (re)starts. */
export function useMyRole(code: string | undefined, playerId: string | null, room: RoomState | null) {
  const [myRole, setMyRole] = useState<MyRole | null>(null);
  // Reload when the status changes or the host deals/reshuffles again.
  const startedKey = room ? `${room.status}-${room.dealCount}` : '';

  useEffect(() => {
    if (!code || !playerId || !room || room.status === 'lobby') {
      setMyRole(null);
      return;
    }
    backend.getMyRole(code, playerId).then(setMyRole).catch(() => setMyRole(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, playerId, startedKey]);

  return myRole;
}

/** Host only: every role. Reloads when the game (re)starts. */
export function useAllRoles(code: string | undefined, room: RoomState | null) {
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const startedKey = room ? `${room.status}-${room.dealCount}` : '';

  useEffect(() => {
    if (!code || !room || room.status === 'lobby') {
      setRoles({});
      return;
    }
    backend.getAllRoles(code).then(setRoles).catch(() => setRoles({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, startedKey]);

  return roles;
}

/** Seconds left on the optional timer (null = no timer running). Ticks every second. */
export function useCountdown(endsAt: string | null): number | null {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [endsAt]);
  if (!endsAt) return null;
  return Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / 1000));
}
