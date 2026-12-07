import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../api/api-config';
import { clientHeadersInterceptor } from '../api/client-headers.interceptor';
import { adminAuthInterceptor } from '../admin/admin-auth';
import { customerAuthInterceptor } from '../customer/customer-auth';
import { ProductDetail, ProductVariant } from '../models/api.models';

export const BASE = 'http://api.test/api/v1';

@Component({ template: '' })
class Blank {}

export function setup(): void {
  localStorage.clear();
  sessionStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      provideHttpClient(
        withInterceptors([clientHeadersInterceptor, adminAuthInterceptor, customerAuthInterceptor]),
      ),
      provideHttpClientTesting(),
      { provide: API_BASE_URL, useValue: BASE },
    ],
  });
}

export function variant(over: Partial<ProductVariant> = {}): ProductVariant {
  return {
    id: 12,
    sku: 'INP-TEX-001-M',
    label: 'M / Vert',
    size: 'M',
    color: 'Vert',
    model: '',
    price_xof: 12000,
    availability: 'in_stock',
    availability_label: 'En stock',
    max_orderable_quantity: 3,
    ...over,
  };
}

export function product(variants: ProductVariant[] = [variant()]): ProductDetail {
  return {
    id: 3,
    slug: 'polo',
    reference: 'INP-TEX-001',
    name: 'Polo',
    short_description: '',
    description: '',
    category: { id: 1, slug: 'textile', name: 'Textile' },
    price_xof: 12000,
    compare_at_price_xof: null,
    currency: 'XOF',
    images: [],
    options: { sizes: ['M'], colors: ['Vert'], models: [] },
    variants,
    availability: 'in_stock',
    availability_label: 'En stock',
    is_coming_soon: false,
    related_products: [],
  };
}
