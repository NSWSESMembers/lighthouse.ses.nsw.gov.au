/*
 * Image lightbox for every page on the site.
 *
 * Any image in the page content (<main>) opens full size in a <dialog> over the
 * page, except small inline icons (img.icon, or anything under 48px wide) and
 * images inside a link to another page. Esc, the close button or a click
 * outside the image closes it; the arrow keys or buttons step through the
 * other images in the same set. A .gallery is its own set; every other image
 * on the page forms one set, in page order. Where the browser supports View
 * Transitions, the image grows out of its place on the page.
 *
 * Gallery images are links to the large file, so without this script they
 * still open on their own. Other images aren't links: the script makes them
 * focusable and clickable.
 */
(function () {
	'use strict';

	var main = document.querySelector('main');
	if (!main || typeof HTMLDialogElement !== 'function') return;

	var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	var VT_NAME = 'lightbox-image';
	var MIN_WIDTH = 48;
	var IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

	// ---- Which images open ----

	function imageLink(img) {
		var link = img.closest('a[href]');
		return link && IMAGE_FILE.test(link.pathname) ? link : null;
	}

	// Candidates, decided from markup alone (layout may not be ready yet).
	function isCandidate(img) {
		if (img.classList.contains('icon') || img.closest('.lightbox')) return false;
		var link = img.closest('a[href]');
		if (link && !imageLink(img)) return false;   // a link to a page: let it be a link
		var w = parseInt(img.getAttribute('width'), 10);
		var h = parseInt(img.getAttribute('height'), 10);
		return !(w && w < MIN_WIDTH) && !(h && h < MIN_WIDTH && !w);
	}

	// At click time: also skip anything rendered tiny or hidden.
	function isOpenable(img) {
		return isCandidate(img) && img.offsetWidth >= MIN_WIDTH;
	}

	function setOf(img) {
		var gallery = img.closest('.gallery');
		var all = Array.prototype.slice.call((gallery || main).querySelectorAll('img'));
		return all.filter(function (i) {
			return isOpenable(i) && (gallery ? true : !i.closest('.gallery'));
		});
	}

	// Images that aren't already links: reachable and usable from the keyboard.
	function prepare(img) {
		if (!isCandidate(img) || img.dataset.lightbox) return;
		img.dataset.lightbox = '';
		if (imageLink(img)) return;
		img.tabIndex = 0;
		img.setAttribute('role', 'button');
		img.setAttribute('aria-haspopup', 'dialog');
		img.classList.add('lightbox-zoomable');
	}
	Array.prototype.forEach.call(main.querySelectorAll('img'), prepare);

	// ---- The dialog ----

	var dialog = document.createElement('dialog');
	dialog.className = 'lightbox';
	dialog.setAttribute('aria-label', 'Image');
	dialog.innerHTML =
		'<figure class="lightbox-stage">' +
			'<img class="lightbox-img" alt="">' +
			'<figcaption class="lightbox-caption"></figcaption>' +
		'</figure>' +
		'<p class="lightbox-count" aria-live="polite"></p>' +
		'<button type="button" class="lightbox-btn lightbox-close" aria-label="Close">' + icon('M6 6l12 12M18 6 6 18') + '</button>' +
		'<button type="button" class="lightbox-btn lightbox-prev" aria-label="Previous image">' + icon('M15 5l-7 7 7 7') + '</button>' +
		'<button type="button" class="lightbox-btn lightbox-next" aria-label="Next image">' + icon('M9 5l7 7-7 7') + '</button>';
	document.body.appendChild(dialog);

	var bigImg = dialog.querySelector('.lightbox-img');
	var caption = dialog.querySelector('.lightbox-caption');
	var count = dialog.querySelector('.lightbox-count');
	var prevBtn = dialog.querySelector('.lightbox-prev');
	var nextBtn = dialog.querySelector('.lightbox-next');

	var items = [];   // the <img> elements of the open set
	var index = 0;

	function icon(d) {
		return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
	}

	function animate() {
		return typeof document.startViewTransition === 'function' && !reduceMotion.matches;
	}

	// The figure's caption if it has one, else the image's alt text. Alt text
	// is already the dialog image's name, so screen readers skip the copy.
	function setCaption(img) {
		var figure = img.closest('figure');
		var figcaption = figure && figure.querySelector('figcaption');
		if (figcaption) {
			caption.innerHTML = figcaption.innerHTML;
			caption.removeAttribute('aria-hidden');
		} else {
			caption.textContent = img.alt;
			caption.setAttribute('aria-hidden', 'true');
		}
	}

	// Load the large image before showing it, so the transition has something to grow into.
	function show(i) {
		index = (i + items.length) % items.length;
		var img = items[index];
		var link = imageLink(img);
		bigImg.src = link ? link.href : (img.currentSrc || img.src);
		bigImg.alt = img.alt;
		setCaption(img);
		var several = items.length > 1;
		prevBtn.hidden = nextBtn.hidden = !several;
		count.textContent = several ? (index + 1) + ' of ' + items.length : '';
		return bigImg.decode ? bigImg.decode().catch(function () {}) : Promise.resolve();
	}

	function open(img) {
		items = setOf(img);
		var start = items.indexOf(img);
		if (!animate()) {
			show(start).then(function () { dialog.showModal(); });
			return;
		}
		img.style.viewTransitionName = VT_NAME;
		document.startViewTransition(function () {
			return show(start).then(function () {
				img.style.viewTransitionName = '';
				bigImg.style.viewTransitionName = VT_NAME;
				dialog.showModal();
			});
		}).finished.finally(function () { bigImg.style.viewTransitionName = ''; });
	}

	// Shrink back into the image being shown, which may not be the one that was
	// clicked. Only when it's on screen: otherwise just fade.
	function close() {
		if (!dialog.open) return;
		var img = items[index];
		if (!animate()) {
			dialog.close();
			return;
		}
		var r = img.getBoundingClientRect();
		var visible = r.bottom > 0 && r.top < window.innerHeight && r.width > 0;
		if (visible) bigImg.style.viewTransitionName = VT_NAME;
		document.startViewTransition(function () {
			bigImg.style.viewTransitionName = '';
			if (visible) img.style.viewTransitionName = VT_NAME;
			dialog.close();
		}).finished.finally(function () { img.style.viewTransitionName = ''; });
	}

	function step(delta) {
		if (items.length < 2) return;
		if (animate()) {
			document.startViewTransition(function () { return show(index + delta); });
		} else {
			show(index + delta);
		}
	}

	// ---- Events ----

	function target(e) {
		var img = e.target.closest('img');
		return img && main.contains(img) && isOpenable(img) ? img : null;
	}

	main.addEventListener('click', function (e) {
		var img = target(e);
		// Let ctrl/cmd/shift-click on a gallery link still open the image in a new tab.
		if (!img || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		open(img);
	});

	main.addEventListener('keydown', function (e) {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		var img = e.target.matches && e.target.matches('img.lightbox-zoomable') ? target(e) : null;
		if (!img) return;
		e.preventDefault();
		open(img);
	});

	dialog.querySelector('.lightbox-close').addEventListener('click', close);
	prevBtn.addEventListener('click', function () { step(-1); });
	nextBtn.addEventListener('click', function () { step(1); });

	// A click on the dimmed area around the image closes it.
	dialog.addEventListener('click', function (e) {
		if (e.target === dialog || e.target.classList.contains('lightbox-stage')) close();
	});

	// Esc: run our close so it animates, rather than the dialog's own.
	dialog.addEventListener('cancel', function (e) {
		e.preventDefault();
		close();
	});

	dialog.addEventListener('keydown', function (e) {
		if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
		else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
	});

	// Return focus to the image that was showing, so keyboard users carry on from there.
	dialog.addEventListener('close', function () {
		var img = items[index];
		var focusable = img && (imageLink(img) || img);
		if (focusable) focusable.focus({ preventScroll: true });
		bigImg.removeAttribute('src');
	});
})();
