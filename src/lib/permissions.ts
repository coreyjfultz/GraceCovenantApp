import type { Permission } from './data';
import type { IconName } from '@/components/ui';

/**
 * The admin jobs a custom role can allow (docs/ROLES.md). Keep in step with valid_permissions()
 * in supabase/migrations/20261218000000_roles_and_guests.sql.
 */
export const PERMISSIONS: { id: Permission; label: string; detail: string; icon: IconName }[] = [
  { id: 'sermons', label: 'Sermons', detail: 'Post sermons and outlines, and upload sermon audio', icon: 'headset-outline' },
  { id: 'events', label: 'Events', detail: 'Add and change events, and see who signed up', icon: 'calendar-outline' },
  { id: 'serving', label: 'Serving & supplies', detail: 'The serving schedule, needs to serve, and supply needs', icon: 'hand-right-outline' },
  { id: 'resources', label: 'Resources', detail: 'The links on the Resources page', icon: 'link-outline' },
  { id: 'livestream', label: 'Live streaming', detail: 'OBS settings, the platforms, and turning watching on', icon: 'radio-outline' },
  { id: 'directory', label: 'Church directory', detail: 'Families: heads of households, wives, children, addresses, birthdays', icon: 'home-outline' },
  { id: 'attendance', label: 'Attendance', detail: 'Take attendance at services, and see the records', icon: 'checkbox-outline' },
];

export const permissionLabel = (p: Permission) => PERMISSIONS.find((x) => x.id === p)?.label ?? p;
