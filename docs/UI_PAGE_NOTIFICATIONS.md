# CleanProf page-level notifications

This is the page-level operation notification standard for the Owner, Supervisor, and Receptionist interfaces.

Future pages use this standard. They do not add a second banner layout, a role-specific copy, or a new notification library.

## Four kinds of feedback

These stay separate.

1. **Page-level operation notifications.** Temporary feedback after an operation the signed-in person just performed. Examples: a site was saved, an invitation was sent, an assignment was updated, or the operation could not be completed. These use the shared page notification.
2. **Persistent contextual announcements.** Conditions that stay next to the affected work. Examples: this site is inactive, shifts cannot be changed while the site is inactive, assignments cannot be changed while the site is inactive, and a QR code cannot be replaced while the site is inactive. These keep the existing contextual `AnnouncementBanner`.
3. **Inline form validation.** Required fields, field errors, and authentication errors inside the form that produced them. These stay in the form.
4. **Notification centre messages.** The bell, unread indicator, and in-app notification list. These are the existing notification delivery system. They are not page banners.

Confirmation dialogs, cleaner attendance countdowns, and operational status indicators also stay where they are.

## Placement

The page notification sits in the main content container:

1. Page heading and supporting description.
2. Page-level actions, such as Invite cleaner and Add site.
3. Page-level notification, only while one is present.
4. Main page content, including search, filters, tabs, and entity cards.

It spans the available content width. It does not enter the sidebar. It does not sit inside an entity header, beside action buttons, inside a tab, or inside search and filter controls.

On the Sites page the order is the application header, the Sites heading and description, Invite cleaner and Add site, the notification, then the master-detail content.

On a phone-sized detail screen the notification stays on that screen, below Back and above the detail content. Saving or assigning does not send the person back to the list only to show the message.

When no notification is present, the host renders nothing and takes no space.

## Shared components

- `AnnouncementBanner` in `apps/frontend/src/components/ui/announcement-banner.tsx` is the visual source. `appearance="contextual"` is the existing announcement. `appearance="page"` is the operation banner.
- `PageNotificationProvider`, `usePageNotification`, and `PageNotificationHost` in `apps/frontend/src/features/shell/page-notification.tsx` hold one current notification for the signed-in workspace.

All three roles use this pair. Do not create a Sites, Cleaners, Supervisors, Owner, Supervisor, or Receptionist banner.

A page calls `notify` after the existing API call confirms the result, then renders one `PageNotificationHost` after its heading and page actions.

## Variants

All four variants share the same structure: a compact rounded banner, a circular icon, a bold title, a description, and a dismiss control. Only the colour, icon, and words change. Colours come from the theme tokens in `apps/frontend/src/theme.css`.

| Variant | Use | Background and border | Icon |
|---|---|---|---|
| Success | The operation completed | `--success-soft` and `--success-soft-border` | Check |
| Error | The operation failed | `--destructive-soft` and `--destructive-soft-border` | Error mark |
| Warning | A condition needs attention | `--warning-soft` and `--warning-soft-border` | Warning triangle |
| Information | General status that is not an error or warning | `--info-soft` and `--info-soft-border` | Information mark |

Copy uses the real entity returned by the operation. A saved site says **Site saved successfully** and “The site details for [site name] have been updated.”

Error text stays actionable. It does not include database errors, stack traces, or internal identifiers beyond what the existing screen already showed.

## Behaviour

- Success is shown only after the backend confirms success. It dismisses after about five seconds, can be closed immediately, and pauses while hovered or focused. A newer notification replaces the current one and restarts the timer.
- Errors stay until dismissed, resolved, or replaced. They do not disappear on a timer.
- Warnings stay while the condition exists and can be dismissed only when that is appropriate.
- Information can dismiss automatically or manually, depending on the message.
- One notification is visible at a time. A repeat of the same operation replaces the current banner instead of stacking another.
- Entrance and exit use a short opacity transition. `motion-safe` keeps that off when reduced motion is requested.
- Showing a notification does not move keyboard focus.

## Responsive behaviour

Use the existing CleanProf breakpoints. Do not add a new application breakpoint for this banner.

- **Desktop:** the expanded navy sidebar and top navigation stay. The banner uses the full content width. The icon, title, description, and close control stay on one row when space allows.
- **Tablet:** the collapsed icon sidebar stays. The banner sits below the page heading or detail Back control. The description wraps. Horizontal margins match the page.
- **Mobile:** the navy header and role bottom navigation stay. The banner uses compact horizontal padding, keeps the icon on the left, the title and description in the middle, and the dismiss control at the top right. Long descriptions wrap. The banner does not cover actions or the bottom navigation, and it does not cause horizontal overflow.

## Accessibility

- Success and information use a polite live region.
- Errors use an assertive alert.
- The dismiss control is named “Dismiss notification” and is at least 44 pixels on the touch target.
- Meaning is carried by the icon and text as well as colour.
- Theme tokens keep contrast in light mode, dark mode, and business themes.

## State

The provider lives around the signed-in workspace. Its reset key is the current membership and page section, so a notification does not follow the person to another page or another business. Logging out unmounts the provider. Query refreshes do not call `notify` again. Timers are cleared when the banner unmounts or a new notification replaces it.

Do not add a global state library for this. Do not add a backend endpoint, table, or migration. Existing API calls, permissions, tenant isolation, and notification-centre delivery stay as they are.
