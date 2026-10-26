import { Component, computed, input } from '@angular/core';
import { Availability } from '../../core/models/api.models';

const TONE: Record<Availability, string> = {
  in_stock: 'badge-green',
  low_stock: 'badge-orange',
  out_of_stock: 'badge-red',
  coming_soon: 'badge-grey',
};

/** Badge de disponibilité : le libellé vient du serveur (availability_label). */
@Component({
  selector: 'app-availability-badge',
  template: `<span class="badge" [class]="'badge ' + tone()">{{ label() }}</span>`,
})
export class AvailabilityBadge {
  readonly availability = input.required<Availability>();
  readonly label = input.required<string>();
  protected tone = computed(() => TONE[this.availability()] ?? 'badge-grey');
}
