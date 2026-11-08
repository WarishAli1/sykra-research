import sqlalchemy as sa
from alembic import op

revision = "014_report_source_of_truth"
down_revision = "013_generating_message_status"
branch_labels = None
depends_on = None

_ART = "CASE WHEN jsonb_typeof(m.citations->'report_artifact'->'sections') = 'array' THEN m.citations->'report_artifact'->'sections' ELSE CAST('[]' AS jsonb) END"


def upgrade():
    op.add_column("reports", sa.Column("title_html", sa.Text()))
    op.add_column("reports", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("report_sections", sa.Column("content_html", sa.Text()))
    op.add_column("report_sections", sa.Column("title_html", sa.Text()))
    op.execute("""DELETE FROM report_sections a USING report_sections b
        WHERE a.report_id = b.report_id AND a.section_key = b.section_key
        AND (a.updated_at, a.id) < (b.updated_at, b.id)""")
    # move rich formatting from the message cache into the durable rows
    op.execute(f"""UPDATE report_sections rs
        SET content_html = NULLIF(e->>'html', ''), title_html = NULLIF(e->>'title_html', '')
        FROM reports r
        JOIN messages m ON m.chat_id = r.chat_id AND m.role = 'assistant',
        LATERAL jsonb_array_elements({_ART}) e
        WHERE rs.report_id = r.id AND e->>'section_id' = rs.section_key""")
    op.execute("""UPDATE reports r SET title_html = NULLIF(m.citations->'report_artifact'->>'title_html', '')
        FROM messages m WHERE m.chat_id = r.chat_id AND m.role = 'assistant'
        AND jsonb_typeof(m.citations->'report_artifact') = 'object'""")
    # remove duplicated leading headings stored by older generation runs
    from app.services.report_document import strip_matching_heading
    bind = op.get_bind()
    for rid, title, content in bind.execute(sa.text("SELECT id, title, content FROM report_sections WHERE content LIKE '%#%'")).fetchall():
        new = strip_matching_heading(content or "", title or "")
        if new != (content or "").strip():
            bind.execute(sa.text("UPDATE report_sections SET content = :c WHERE id = :i"), {"c": new, "i": rid})
    op.create_unique_constraint("uq_report_sections_report_key", "report_sections", ["report_id", "section_key"])


def downgrade():
    op.drop_constraint("uq_report_sections_report_key", "report_sections", type_="unique")
    op.drop_column("report_sections", "title_html")
    op.drop_column("report_sections", "content_html")
    op.drop_column("reports", "version")
    op.drop_column("reports", "title_html")