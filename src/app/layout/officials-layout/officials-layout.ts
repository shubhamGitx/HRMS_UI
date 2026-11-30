import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, Output, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { OfficialsSidebarComponent, OfficialSidebarItem } from './sidebar/officials-sidebar';

@Component({
  selector: 'app-officials-layout',
  standalone: true,
  imports: [CommonModule, OfficialsSidebarComponent],
  templateUrl: './officials-layout.html',
  styleUrls: ['../../pages/dashboard/dashboard.css', '../../pages/maker/dashboard/maker-dashboard.css'],
})
export class OfficialsLayoutComponent {
  private readonly session = inject(AuthSessionService);
  private readonly router = inject(Router);

  @Input() items: readonly OfficialSidebarItem[] = [];
  @Input() activeKey = 'dashboard';
  @Input() roleLabel = 'Official';
  @Input() workspaceLabel = 'OFFICIAL WORKSPACE';
  @Input() footerOffice = '';
  @Input() footerPeriod = '';
  @Output() itemSelected = new EventEmitter<string>();

  readonly user = this.session.user;
  readonly currentDateTime = new Date().toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
  });
  profileMenuOpen = false;
  mobileMenuOpen = false;
  selectItem(key: string): void {
    this.mobileMenuOpen = false;
    this.itemSelected.emit(key);
  }

  toggleMobileMenu(): void { this.mobileMenuOpen = !this.mobileMenuOpen; }
  toggleProfileMenu(event: Event): void { event.stopPropagation(); this.profileMenuOpen = !this.profileMenuOpen; }
  @HostListener('document:click') closeProfileMenu(): void { this.profileMenuOpen = false; }
  onLogout(): void {
    this.session.clear();
    this.router.navigate(['/login'], { queryParams: { role: 'admin' } });
  }
}
