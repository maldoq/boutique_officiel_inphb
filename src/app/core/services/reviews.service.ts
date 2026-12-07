import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';
import { API_BASE_URL } from '../api/api-config';
import { toApiError } from '../api/api-error';
import { MyReview, MyReviewState, ReviewOrdering, ReviewPage } from '../models/api.models';

/** Avis clients : lecture publique, écriture par le client connecté (jeton client sur /me/). */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);

  list(
    slug: string,
    opts: { page?: number; ordering?: ReviewOrdering; rating?: number | null } = {},
  ): Observable<ReviewPage> {
    let params = new HttpParams().set('page', opts.page ?? 1).set('page_size', 5);
    if (opts.ordering) params = params.set('ordering', opts.ordering);
    if (opts.rating) params = params.set('rating', opts.rating);
    return this.http
      .get<ReviewPage>(`${this.base}/products/${encodeURIComponent(slug)}/reviews/`, { params })
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  mine(slug: string): Observable<MyReviewState> {
    return this.http
      .get<MyReviewState>(`${this.base}/me/reviews/${encodeURIComponent(slug)}/`)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  save(slug: string, rating: number, comment: string): Observable<MyReviewState> {
    return this.http
      .put<MyReviewState>(`${this.base}/me/reviews/${encodeURIComponent(slug)}/`, {
        rating,
        comment,
      })
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  remove(slug: string): Observable<void> {
    return this.http
      .delete<void>(`${this.base}/me/reviews/${encodeURIComponent(slug)}/`)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  myReviews(): Observable<MyReview[]> {
    return this.http
      .get<MyReview[]>(`${this.base}/me/reviews/`)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }
}
