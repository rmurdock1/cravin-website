import Link from 'next/link';
import { requireStaff } from '@/lib/admin-auth';
import { canUseCatering, canUseHr } from '@/lib/roles';
import { AdminBreadcrumb } from '@/components/admin/AdminBreadcrumb';

export const dynamic = 'force-dynamic';

// The walkthrough linked from the welcome message and the admin home. Keep it in
// step with the screens it describes: button labels here should match the UI.
export default async function GuidePage() {
  const { profile } = await requireStaff();
  const isAdmin = profile.role === 'owner';
  const hr = canUseHr(profile.role);
  const catering = canUseCatering(profile.role);

  return (
    <main className="admin-wrap admin-guide">
      <AdminBreadcrumb trail={[{ label: 'Admin', href: '/admin' }, { label: 'Getting Started' }]} />
      <h1>Getting Started</h1>
      <p className="admin-hint">
        Everything you can do in the Cravin admin, step by step. Come back here any time from the
        admin home.
      </p>

      {/* A div, not <nav>: the global `nav` rule styles the fixed site navbar. */}
      <div className="admin-guide-toc" role="navigation" aria-label="Guide contents">
        <a href="#signing-in">Signing in</a>
        {catering && <a href="#catering">Catering</a>}
        {hr && <a href="#postings">Job Postings</a>}
        {hr && <a href="#applicants">Applicants</a>}
        {hr && <a href="#staff">Staff &amp; document scanning</a>}
        {isAdmin && <a href="#team">Team Access</a>}
        <a href="#privacy">Privacy</a>
      </div>

      <section id="signing-in" className="admin-guide-section">
        <h2>Signing in</h2>
        <ol>
          <li>Go to <strong>www.cravinjc.com/admin</strong>.</li>
          <li>
            Click <strong>Continue with Google</strong> and choose the Google account for the email
            address you were invited with. There&apos;s no password to remember.
          </li>
          <li>
            You&apos;re signed out automatically after <strong>30 minutes</strong> without activity.
            Just sign in again.
          </li>
        </ol>
        <p className="admin-guide-tip">
          Seeing <strong>Access pending</strong>? Your account needs to be switched on. Ask an Admin
          to activate you in Team Access.
        </p>
      </section>

      {catering && (
        <section id="catering" className="admin-guide-section">
          <h2>Catering</h2>
          <p>
            Every request from the catering page (Build Your Order and Quick Inquiry) lands on the{' '}
            <Link href="/admin/catering">Catering</Link> board within seconds. The Catering card on the admin
            home shows how many need a reply.
          </p>
          <ul>
            <li>
              Leads are grouped by stage: <strong>New</strong>, <strong>Contacted</strong>,{' '}
              <strong>Quoted</strong>, <strong>Confirmed</strong>, <strong>Completed</strong> and{' '}
              <strong>Lost</strong>. Filter by location, stage, event date or <strong>Needs reply</strong>.
            </li>
            <li>
              <strong>Needs reply</strong> (red) means a lead is still New after the response time limit,
              counted in business hours. <strong>Event soon</strong> means the event is within the minimum
              notice. <strong>Closed day</strong> means the store is closed on the event date.
            </li>
            <li>
              Open a lead to call, text or email the customer. Tap <strong>Log a call</strong> or{' '}
              <strong>Mark contacted</strong> after you reach out, so the lead leaves New.
            </li>
            <li>
              Moving to <strong>Quoted</strong> asks for the quote amount. <strong>Confirmed</strong> uses the
              quote as the final amount unless you change it. <strong>Lost</strong> asks why. Use{' '}
              <strong>Spam</strong> for anything that is not a real request; it is left out of every number.
            </li>
            <li>
              Website prices are always recalculated on our side. If the customer&apos;s screen showed a
              different total, the lead says so.
            </li>
            <li>
              Took an order by phone, walk-in or EZCater? Use <strong>+ Add lead</strong> so all catering
              is in one place.
            </li>
            <li>
              <strong>Customers</strong> lists everyone who has asked for catering, with all their
              requests and booked total.
            </li>
            <li>
              When catering emails are on, each website request gets an <strong>automatic reply</strong>{' '}
              (it promises an answer by the next business day, and says so plainly when the date is a closed
              day or very soon), and catering@ gets a <strong>new lead alert</strong>. Hit Reply on the alert
              to answer the customer directly. Both show on the lead&apos;s timeline.
            </li>
            <li>
              A lead still <strong>New</strong> past the reply time gets a <strong>reminder</strong> email, and
              a second one at twice the time. Tap <strong>Mark contacted</strong> once you&apos;ve replied and
              they stop.
            </li>
            {profile.role === 'owner' && (
              <li>
                Admins: <Link href="/admin/catering/settings">Catering settings</Link> turns emails on or off,
                sets who gets alerts and reminders, and holds the closed days (with suggested holidays).
              </li>
            )}
          </ul>
        </section>
      )}

      {hr && (
        <>
      <section id="postings" className="admin-guide-section">
        <h2>Job Postings</h2>
        <p>Openings you publish here appear on the public careers page.</p>
        <h3>Create a posting</h3>
        <ol>
          <li>Open <Link href="/admin/postings">Job Postings</Link> and click <strong>+ New posting</strong>.</li>
          <li>
            To save time, pick a saved role from <strong>Start from a template</strong>, or start blank.
          </li>
          <li>
            Fill in the job title, the <strong>location</strong> (one store or All Locations), the
            employment type and a short description. Add responsibilities, requirements and perks
            one line at a time.
          </li>
          <li>
            Click <strong>Save as draft</strong> to keep it hidden, or <strong>Publish posting</strong> to
            put it live on the careers page.
          </li>
        </ol>
        <h3>Manage postings</h3>
        <ul>
          <li>Each posting shows <strong>Live</strong> or <strong>Draft</strong>. Use <strong>Publish</strong> / <strong>Unpublish</strong> to switch.</li>
          <li><strong>Edit</strong> changes a posting; <strong>Delete</strong> removes it for good.</li>
          <li>
            Posting the same role again later? While editing, click <strong>Save as template</strong> and
            give it a name. Templates are listed at the bottom of Job Postings.
          </li>
        </ul>
      </section>

      <section id="applicants" className="admin-guide-section">
        <h2>Applicants</h2>
        <p>
          Everyone who applies on the careers page lands here. The Applicants card on the admin home
          shows how many are <strong>new</strong>.
        </p>
        <ul>
          <li>
            <Link href="/admin/applicants">Applicants</Link> are grouped into <strong>New</strong>,{' '}
            <strong>Reviewed</strong> and <strong>Hired</strong>. Opening an application marks it reviewed.
          </li>
          <li>
            <strong>Resume → View</strong> opens their resume in a new tab. If they send one later by
            email, use <strong>Upload resume</strong> (or <strong>Replace</strong> to swap it).
          </li>
          <li>
            <strong>HR Notes</strong>: interview notes, follow-ups, references. Click{' '}
            <strong>Save Notes</strong>. Only Admins and HR Managers can see them.
          </li>
          <li>
            <strong>Hire → Staff</strong> creates their staff profile from the application (name, email,
            phone, the position as their job title, preferred store) and copies their resume into their
            documents. You land on their profile to fill in the rest.
          </li>
          <li><strong>Delete</strong> removes the application and its resume for good.</li>
        </ul>
      </section>

      <section id="staff" className="admin-guide-section">
        <h2>Staff &amp; document scanning</h2>
        <h3>Add someone with Scan ✨</h3>
        <ol>
          <li>Open <Link href="/admin/staff">Staff</Link> and click <strong>Add Staff</strong>.</li>
          <li>
            Under <strong>Start with a document</strong>, choose the document type (I-9, W-4, offer letter,
            certification, ID, resume or other), choose the file and click <strong>Upload</strong>. PDF, JPG,
            PNG, HEIC and Word files up to 10 MB are accepted.
          </li>
          <li>
            PDFs and photos (JPG, PNG, GIF, WebP) are <strong>scanned automatically</strong> after upload. The
            scan reads the <strong>name, job title, email, phone, address, start date, employment type, store
            and emergency contact (name, phone and relationship)</strong>, whichever the document includes.
            Word files can&apos;t be scanned.
          </li>
          <li>
            Check what it found. Untick anything that&apos;s wrong, then click <strong>Apply</strong> to fill
            in the details. Fields filled this way are marked <strong>✨ from scan</strong>.
          </li>
          <li>
            Finish the rest: tick every <strong>location</strong> they work at, then set employment type,
            status and hire date. Click <strong>Save Profile</strong>. Nothing is saved until you do.
          </li>
        </ol>
        <p className="admin-guide-tip">
          No document handy? Skip the scan and type the details in. New job titles are added to the list
          automatically for next time.
        </p>
        <h3>Keep profiles up to date</h3>
        <ul>
          <li>Click anyone in the directory to see their profile, then <strong>Edit</strong> to change it.</li>
          <li>
            Changed your mind while adding someone? <strong>Discard</strong> deletes the unsaved profile and
            anything you uploaded. If you leave without saving, it waits under <strong>Unsaved drafts</strong>{' '}
            on the Staff page, where you can <strong>Continue</strong> or <strong>Delete</strong> it.
          </li>
          <li>
            On a profile page you can upload more documents at any time. There, applying a scan updates
            the profile straight away.
          </li>
          <li>
            The directory groups people by store. Anyone at two or more stores shows as{' '}
            <strong>Floating</strong>. Set status to <strong>Former</strong> when someone leaves to keep
            their records without counting them.
          </li>
          <li><strong>Delete</strong> removes a profile and all of its documents for good.</li>
        </ul>
      </section>
        </>
      )}

      {isAdmin && (
        <section id="team" className="admin-guide-section">
          <h2>Team Access (Admins only)</h2>
          <ul>
            <li>
              Invite someone with the email address of their Google account and choose{' '}
              <strong>HR Manager</strong>, <strong>Catering Manager</strong> or <strong>Admin</strong>.
              Catering Managers see catering only; HR Managers see HR only.
            </li>
            <li>
              Invites don&apos;t send an email. Use <strong>Welcome message</strong> to copy a ready-made
              message, or open it in Gmail and send it yourself.
            </li>
            <li>Change someone&apos;s role, or <strong>Deactivate</strong> them to remove access immediately.</li>
          </ul>
        </section>
      )}

      <section id="privacy" className="admin-guide-section">
        <h2>Privacy</h2>
        <ul>
          <li>
            Documents and resumes are stored privately. Links to open them expire after 60 seconds, and
            every view is logged.
          </li>
          <li>Scanning never extracts Social Security numbers or dates of birth.</li>
          <li>On a shared computer, sign out from the admin home when you&apos;re done.</li>
        </ul>
      </section>
    </main>
  );
}
