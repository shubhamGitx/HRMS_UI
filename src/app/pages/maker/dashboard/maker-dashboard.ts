import { CommonModule } from '@angular/common';
import { Component, signal } from '@angular/core';
import { OfficialsLayoutComponent } from '../../../layout/officials-layout/officials-layout';

export type MakerMenuKey =
  | 'dashboard'
  | 'attendance'
  | 'adjustments'
  | 'generate-bill'
  | 'supplementary'
  | 'returned-bills'
  | 'bill-history';

export interface MakerSidebarItem {
  key: MakerMenuKey;
  label: string;
  icon: string;
  dotTone?: 'green';
  badgeCount?: number;
}

export interface MakerStatCard {
  label: string;
  value: string;
  sublabel: string;
  tone?: 'default' | 'teal' | 'amber' | 'danger';
}

export interface MakerPayrollBatch {
  billNo: string;
  type: string;
  staffCount: number;
  netPayable: string;
  status: 'DRAFT' | 'RETURNED' | 'PAID';
  actionLabel: 'Submit' | 'Fix' | 'View';
}

export interface MakerReadinessItem {
  label: string;
  tone: 'ok' | 'warn' | 'info';
  icon: string;
}

@Component({
  selector: 'app-maker-dashboard',
  standalone: true,
  imports: [CommonModule, OfficialsLayoutComponent],
  templateUrl: './maker-dashboard.html',
  styleUrls: ['../../dashboard/dashboard.css', './maker-dashboard.css']
})
export class MakerDashboard {
  readonly activeMenu = signal<MakerMenuKey>('dashboard');
  readonly actionMessage = signal('');

  readonly sidebarItems: readonly MakerSidebarItem[] = [
    { key: 'dashboard', label: 'Dashboard', icon: 'bi-grid' },
    { key: 'attendance', label: 'Attendance Status', icon: 'bi-clock', dotTone: 'green' },
    { key: 'adjustments', label: 'Monthly Adjustments', icon: 'bi-sliders' },
    { key: 'generate-bill', label: 'Generate Payroll Bill', icon: 'bi-file-earmark-text' },
    { key: 'supplementary', label: 'Supplementary & Arrears', icon: 'bi-wallet2' },
    { key: 'returned-bills', label: 'Returned Bills', icon: 'bi-arrow-counterclockwise', badgeCount: 1 },
    { key: 'bill-history', label: 'Bill History & Drafts', icon: 'bi-journal-text' }
  ];

  readonly statCards: readonly MakerStatCard[] = [
    {
      label: 'Eligible Employees',
      value: '41',
      sublabel: '1 Excluded: Draft Salary',
      tone: 'default'
    },
    {
      label: 'Monthly Adjustments',
      value: '5',
      sublabel: '3 Arrears, 2 Recoveries',
      tone: 'teal'
    },
    {
      label: 'Draft Bills',
      value: '1',
      sublabel: 'Ready to Submit to Checker',
      tone: 'amber'
    },
    {
      label: 'Returned Bills',
      value: '1',
      sublabel: 'Action Required from Checker',
      tone: 'danger'
    }
  ];

  readonly returnNotice = {
    billNo: 'OCT-2026-SUP-01',
    message: 'Bill OCT-2026-SUP-01 returned — Verify EPF cap for Rajesh Kumar (DEPT-2024-019)'
  };

  readonly payrollBatches: readonly MakerPayrollBatch[] = [
    {
      billNo: 'NOV-2026-REG-01',
      type: 'REGULAR',
      staffCount: 41,
      netPayable: '₹14,82,450',
      status: 'DRAFT',
      actionLabel: 'Submit'
    },
    {
      billNo: 'OCT-2026-SUP-01',
      type: 'SUPP (Seq 1)',
      staffCount: 2,
      netPayable: '₹64,200',
      status: 'RETURNED',
      actionLabel: 'Fix'
    },
    {
      billNo: 'OCT-2026-REG-01',
      type: 'REGULAR',
      staffCount: 40,
      netPayable: '₹14,45,100',
      status: 'PAID',
      actionLabel: 'View'
    }
  ];

  readonly readinessChecklist: readonly MakerReadinessItem[] = [
    {
      label: 'Attendance Locked (41/41)',
      tone: 'ok',
      icon: 'bi-check-circle-fill'
    },
    {
      label: 'Active Locked Salaries (41)',
      tone: 'ok',
      icon: 'bi-check-circle-fill'
    },
    {
      label: '1 Staff Excluded (Draft Config)',
      tone: 'warn',
      icon: 'bi-exclamation-triangle-fill'
    },
    {
      label: '2 Bounced Slips Pending SUP Bill',
      tone: 'info',
      icon: 'bi-info-circle-fill'
    }
  ];

  get activeMenuItem(): MakerSidebarItem {
    return this.sidebarItems.find((item) => item.key === this.activeMenu()) ?? this.sidebarItems[0];
  }

  selectMenu(key: string): void {
    const item = this.sidebarItems.find(candidate => candidate.key === key);
    if (!item) return;
    this.activeMenu.set(item.key);
    this.actionMessage.set('');
  }

  onGenerateRegularBill(): void {
    this.actionMessage.set('Generate Regular Bill preview: Nov 2026 regular payroll batch for 41 eligible staff.');
  }

  onBatchAction(actionLabel: string, billNo: string): void {
    if (actionLabel === 'Fix') {
      this.actionMessage.set(`Opening correction preview for returned bill ${billNo}.`);
    } else if (actionLabel === 'Submit') {
      this.actionMessage.set(`Submission preview: Bill ${billNo} is staged for Checker review.`);
    } else {
      this.actionMessage.set(`Viewing summary for paid bill ${billNo}.`);
    }
  }

  dismissActionMessage(): void {
    this.actionMessage.set('');
  }

}
