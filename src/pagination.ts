import type { Page } from './types.js';

/**
 * Resultado de un `list(...)`. Con `await` da la primera página tal cual la devuelve la API;
 * con `for await` recorre todos los elementos, pidiendo las páginas siguientes con `nextCursor`
 * (en `startingAfter`) hasta que `hasMore` sea `false`. Las páginas se piden recién al iterar.
 */
export class PageList<T> implements PromiseLike<Page<T>>, AsyncIterable<T> {
  private first: Promise<Page<T>> | undefined;

  constructor(private readonly fetchPage: (startingAfter: string | undefined) => Promise<Page<T>>, private readonly startingAfter?: string) {}

  then<A = Page<T>, B = never>(
    onfulfilled?: ((value: Page<T>) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    return this.firstPage().then(onfulfilled, onrejected);
  }

  /** La primera página se pide una sola vez, aunque se haga `await` y luego `for await`. */
  private firstPage(): Promise<Page<T>> {
    this.first ??= this.fetchPage(this.startingAfter);
    return this.first;
  }

  async *[Symbol.asyncIterator](): AsyncIterator<T> {
    let page = await this.firstPage();
    for (;;) {
      yield* page.data;
      if (!page.hasMore || !page.nextCursor) return;
      page = await this.fetchPage(page.nextCursor);
    }
  }
}
