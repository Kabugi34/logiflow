import { Routes } from '@angular/router';

export const DRIVER_ROUTES: Routes = [
  { path: 'invite', loadComponent: () => import('./pages/driver-invite.component').then(module => module.DriverInviteComponent) },
  {
    path: '',
    loadComponent: () => import('./pages/driver-directory.component').then(module => module.DriverDirectoryComponent)
  }
];
