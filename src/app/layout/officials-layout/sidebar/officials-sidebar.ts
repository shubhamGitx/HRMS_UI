import { CommonModule } from '@angular/common';
import { Component, DestroyRef, EventEmitter, Input, Output, inject } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { NavigationConfigService } from '../../../core/services/navigation-config.service';

export interface OfficialSidebarItem {
  key: string;
  label: string;
  icon: string;
  dotTone?: 'green';
  badgeCount?: number;
}

@Component({
  selector: 'app-officials-sidebar',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './officials-sidebar.html',
  styleUrls: ['../../../pages/maker/dashboard/maker-dashboard.css', './officials-sidebar.css'],
})
export class OfficialsSidebarComponent {
  private readonly navigation = inject(NavigationConfigService);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);

  @Input() items: readonly OfficialSidebarItem[] = [];
  @Input() activeKey = 'dashboard';
  @Input() workspaceLabel = 'OFFICIAL WORKSPACE';
  @Input() mobileOpen = false;
  @Output() itemSelected = new EventEmitter<string>();

  private dashboardItem: OfficialSidebarItem | null = null;
  private menuLoaded = false;

  constructor() {
    toObservable(this.language.langCode).pipe(
      switchMap(lang => this.navigation.getMenu(lang)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(items => {
      const dashboard = items.find(item => item.route?.split('?')[0] === '/dashboard');
      this.dashboardItem = dashboard
        ? { key: 'dashboard', label: dashboard.label, icon: dashboard.icon || 'bi-grid' }
        : null;
      this.menuLoaded = items.length > 0;
    });
  }

  get visibleItems(): readonly OfficialSidebarItem[] {
    const staticItems = this.items.filter(item => item.key !== 'dashboard');
    const dashboard = this.dashboardItem ?? (!this.menuLoaded ? this.items.find(item => item.key === 'dashboard') : null);
    return dashboard ? [dashboard, ...staticItems] : staticItems;
  }

  selectItem(key: string): void { this.itemSelected.emit(key); }
}
