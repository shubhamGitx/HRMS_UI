// Generic modal window. Other dialogs put their content inside it.
//   <app-pay-matrix-dialog [title]="'Edit Pay Matrix' | translate" [wide]="true" (closed)="...">
import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';
import { TranslatePipe } from '../../../../../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-pay-matrix-dialog',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './pay-matrix-dialog.html',
  styleUrls: ['./pay-matrix-dialog.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayMatrixDialogComponent {
  readonly title = input.required<string>();
  readonly wide = input<boolean>(false);
  /** When true the X button and Escape do nothing (a save is running). */
  readonly busy = input<boolean>(false);
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.requestClose();
  }

  requestClose(): void {
    if (!this.busy()) {
      this.closed.emit();
    }
  }
}
